// Modules MOD-e2 (migration 0186; docs/specs/modules.md MOD-19, MOD-20): module reports. Which
// add-on modules and package each organisation has, and each module's uses in a period, counts
// only: a count under the reports' minimum group size is empty. Owners only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
let t: TestDb;
let emis = 500200000;

async function org(kind: string, name: string): Promise<string> {
  emis += 1;
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name, emis) values ($1, $2, $3) returning id`,
    [kind, name, kind === 'school' ? String(emis) : null]
  );
  if (o === undefined) throw new Error('no organisation');
  return o.id;
}
const rooms = (orgId: string, n: number, voice = 0) =>
  t.owner(
    `insert into public.room_log (circle_kind, circle_id, organisation_id, opened_at, voice_minutes)
     select 'staff', gen_random_uuid(), $1, '2027-03-10', $3 from generate_series(1, $2)`,
    [orgId, n, voice]
  );

interface Row {
  organisation: string;
  package: string | null;
  addons_on: string[];
  usage: Record<string, number | null>;
}
interface Total {
  id: string;
  measured: boolean;
  organisations_on: number;
  uses: string | null;
}

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [EDITOR]: 'ed@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
});

describe('module reports', () => {
  it('are owners only, for a period of at most a year', async () => {
    await expect(
      t.as(EDITOR, `select * from public.module_report('2027-01-01', '2027-03-31')`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ROOT, `select * from public.module_report_totals('2027-01-01', '2028-06-30')`)
    ).rejects.toThrow(/at most a year/);
    await expect(
      t.as(ROOT, `select * from public.module_report('2027-03-31', '2027-01-01')`)
    ).rejects.toThrow(/at most a year/);
    await expect(
      t.as(ROOT, `select * from public.module_usage_cells(current_date, current_date)`)
    ).rejects.toThrow(/permission denied/);
  });

  it('show each organisation’s package and add-on modules (MOD-19)', async () => {
    const school = await org('school', 'Sizwe Primary');
    await org('club', 'Robo Club');
    await t.as(
      ROOT,
      `select public.save_module_package('programme', 'Programme', null, array['class_kits'],
         'Packages for the pilot')`
    );
    await t.as(
      ROOT,
      `select public.set_organisation_package($1, 'programme', 'Pilot school 2027')`,
      [school]
    );
    const all = await t.as<Row>(
      ROOT,
      `select organisation, package, addons_on, usage from public.module_report('2027-01-01', '2027-03-31')`
    );
    expect(all.map((r) => r.organisation)).toEqual(['Robo Club', 'Sizwe Primary']);
    const s = all.find((r) => r.organisation === 'Sizwe Primary');
    expect(s?.package).toBe('programme');
    expect(s?.addons_on).toContain('class_kits');
    expect(s?.addons_on.every((m) => !['lessons', 'editor'].includes(m))).toBe(true);
    const packaged = await t.as<Row>(
      ROOT,
      `select organisation from public.module_report('2027-01-01', '2027-03-31', null, 'programme')`
    );
    expect(packaged.map((r) => r.organisation)).toEqual(['Sizwe Primary']);
    const none = await t.as<Row>(
      ROOT,
      `select organisation from public.module_report('2027-01-01', '2027-03-31', 'school', '-')`
    );
    expect(none).toEqual([]);
  });

  it('count uses in the period, empty under the minimum group size (MOD-20)', async () => {
    const big = await org('school', 'Big School');
    const small = await org('school', 'Small School');
    await rooms(big, 12, 5);
    await rooms(small, 3);
    const rows = await t.as<Row>(
      ROOT,
      `select organisation, usage from public.module_report('2027-03-01', '2027-03-31')`
    );
    const by = Object.fromEntries(rows.map((r) => [r.organisation, r.usage]));
    expect(by['Big School']).toEqual({ build_together: 12, build_together_voice: 12 });
    expect(by['Small School']).toEqual({ build_together: null });
    const totals = await t.as<Total>(
      ROOT,
      `select id, measured, organisations_on, uses from public.module_report_totals('2027-03-01', '2027-03-31')`
    );
    const tot = Object.fromEntries(totals.map((r) => [r.id, r]));
    expect(String(tot['build_together']?.uses)).toBe('15');
    expect(String(tot['build_together_voice']?.uses)).toBe('12');
    expect(tot['ai_helper']).toMatchObject({ measured: true, uses: null });
    expect(tot['seasons']).toMatchObject({ measured: false, uses: null });
    expect(tot['lessons']?.organisations_on).toBe(2);
    // Outside the period: nothing.
    const april = await t.as<Row>(
      ROOT,
      `select usage from public.module_report('2027-04-01', '2027-04-30', 'school')`
    );
    expect(april.every((r) => Object.keys(r.usage).length === 0)).toBe(true);
  });
});
