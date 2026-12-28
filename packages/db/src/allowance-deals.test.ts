// Allowances AL-e1 (migrations 0557, 0558; docs/specs/allowances.md AL-6, AL-15, AL-16): sponsor
// deals for named schools and clubs. A deal raises a school's allowance for its dates, then its
// grace period, then the level above applies again (acceptance 3). Owners only, audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const L = 'accounts.learners_per_class';
let t: TestDb;
let org: string;
let sponsor: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const allowance = (limit = L) =>
  one(
    t.owner<{ v: string }>(`select public.module_limit_value($1, $2)::text as v`, [limit, org])
  ).then((r) => Number(r.v));
const save = (
  over: {
    id?: string | null;
    values?: Record<string, unknown>;
    orgs?: string[];
    starts?: string | null;
    ends?: string | null;
    grace?: number | null;
    who?: string;
  } = {}
) =>
  one(
    t.as<{ id: string }>(
      over.who ?? ROOT,
      `select public.save_allowance_deal($1, $2, 'Limpopo reading', $3::jsonb, $4::uuid[],
         $5::date, $6::date, $7, 'Sponsor pays for bigger classes') as id`,
      [
        over.id ?? null,
        sponsor,
        JSON.stringify(over.values ?? { [L]: 80 }),
        over.orgs ?? [org],
        over.starts ?? null,
        over.ends === undefined ? '2099-12-31' : over.ends,
        over.grace ?? null
      ]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [ADMIN]: 'admin@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ADMIN, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.owner(`update public.organisations set quintile = 2 where id = $1`, [org]);
  await t.as(ROOT, `select public.set_allowances_on(true, 'Allowances on for the test')`);
  ({ id: sponsor } = await one(
    t.owner<{ id: string }>(
      `insert into public.fr_organisations (name, website, kind, card)
       values ('Bright Futures Trust', 'https://bright.example.org', 'foundation_trust', 'kept')
       returning id`
    )
  ));
});

describe('sponsor deals (AL-e1)', () => {
  it('raise a school’s allowance for the deal’s dates, then grace, then the level above', async () => {
    expect(await allowance()).toBe(40);
    const id = await save();
    expect(await allowance()).toBe(80);
    // Ended 10 days ago, in its 30 days' grace: still the deal's value.
    await save({ id, starts: '2020-01-01', ends: '2020-01-01' });
    await t.owner(
      `update public.allowance_grants set ends_on = current_date - 10 where source_id = $1`,
      [id]
    );
    expect(await allowance()).toBe(80);
    await t.owner(
      `update public.allowance_grants set ends_on = current_date - 31 where source_id = $1`,
      [id]
    );
    expect(await allowance()).toBe(40);
    // Not started yet.
    await save({ id, starts: '2099-01-01', ends: '2099-12-31' });
    expect(await allowance()).toBe(40);
  });

  it('rank below an exception and above the wider levels', async () => {
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'province', 'Limpopo', null, 50, null, null, null, 'Limpopo gets fifty')`,
      [L]
    );
    expect(await allowance()).toBe(50);
    await save({ values: { [L]: 70 } });
    expect(await allowance()).toBe(70);
    // A second sponsor's smaller deal never shrinks the first.
    await save({ values: { [L]: 60 } });
    expect(await allowance()).toBe(70);
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'organisation', null, $2, 45, null, current_date + 5, null, 'Exception for the test')`,
      [L, org]
    );
    expect(await allowance()).toBe(45);
  });

  it('end at once with a reason, and every change is audited', async () => {
    const id = await save();
    await t.as(ROOT, `select public.end_allowance_deal($1, 'The sponsor withdrew the deal')`, [id]);
    expect(await allowance()).toBe(40);
    const { n } = await one(
      t.owner<{ n: string }>(
        `select count(*)::text as n from public.audit_log where action = 'allowances.deal'`
      )
    );
    expect(Number(n)).toBe(2);
    const list = await one(
      t.as<{ l: { deals: unknown[]; sponsors: { name: string }[] } }>(
        ROOT,
        `select public.allowance_deals_list() as l`
      )
    );
    expect(list.l.deals).toEqual([]);
    expect(list.l.sponsors.map((s) => s.name)).toEqual(['Bright Futures Trust']);
  });

  it('are for owners only, and check what they are given', async () => {
    await expect(save({ who: ADMIN })).rejects.toThrow(/only an owner/);
    await expect(save({ values: { 'helper.questions_per_day': 5 } })).rejects.toThrow(
      /not an allowance/
    );
    await expect(save({ values: { [L]: 100000 } })).rejects.toThrow(/from .* to/);
    await expect(save({ values: {} })).rejects.toThrow(/at least one/);
    await expect(save({ ends: null })).rejects.toThrow(/end date/);
    await expect(save({ orgs: [ADMIN] })).rejects.toThrow(/school or club/);
  });
});
