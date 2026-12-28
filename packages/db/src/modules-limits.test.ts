// Modules MOD-f2 (migration 0187; docs/specs/modules.md MOD-21, MOD-23, MOD-24, MOD-30, MOD-31):
// sub-switches and limits in the database: the same register as packages/modules, values per level
// that only narrow, safety limits that only tighten, and today's caps read unchanged.
import { beforeEach, describe, expect, it } from 'vitest';
import { effectiveLimit, LIMIT_BY_ID, LIMITS, SUB_SWITCHES } from '../../modules/src/limits';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let org: string;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const value = async (
  id: string,
  o: string | null = null,
  uk: string | null = null,
  u: string | null = null
) =>
  Number(
    (
      await one(
        t.owner<{ v: string }>(`select public.module_limit_value($1, $2, $3, $4) as v`, [
          id,
          o,
          uk,
          u
        ])
      )
    ).v
  );
const subOn = async (
  id: string,
  o: string | null = null,
  uk: string | null = null,
  u: string | null = null
) =>
  (
    await one(
      t.owner<{ on: boolean }>(`select public.module_sub_on($1, $2, $3, $4) as on`, [id, o, uk, u])
    )
  ).on;
const setLimit = (
  who: string,
  id: string,
  level: string,
  v: number | null,
  opts: { kind?: string; org?: string; uk?: string; u?: string } = {}
) =>
  t.as(
    who,
    `select public.set_module_limit($1, $2, $3, $4, $5, $6, $7, 'Pilot settings for 2027')`,
    [id, level, opts.kind ?? null, opts.org ?? null, opts.uk ?? null, opts.u ?? null, v]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, OTHER]) await t.as(u, `select public.touch_adult()`);
  org = (
    await one(
      t.as<{ id: string }>(
        ADMIN,
        `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
      )
    )
  ).id;
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  cls = (
    await one(
      t.as<{ id: string }>(ADMIN, `select public.create_class($1, 'Grade 4A', '3-4', 'en') as id`, [
        org
      ])
    )
  ).id;
});

describe('the register in the database (MOD-21, MOD-22)', () => {
  it('is the same as packages/modules', async () => {
    const subs = await t.owner<{ id: string; module: string; feature: string | null }>(
      `select id, module, feature from public.module_subs`
    );
    const byId = (a: { id?: unknown }, b: { id?: unknown }) =>
      String(a.id) < String(b.id) ? -1 : 1;
    expect(subs.sort(byId)).toEqual(
      [...SUB_SWITCHES]
        .map((s) => ({ id: s.id, module: s.module, feature: s.feature ?? null }))
        .sort(byId)
    );
    const rows = await t.owner<Record<string, unknown>>(
      `select id, module, sub, kind, unit, per, win, direction, dflt::float8 as dflt, floor::bigint::text as floor,
              ceiling::text as ceiling, safety, levels, source from public.module_limits`
    );
    expect(rows.sort(byId)).toEqual(
      [...LIMITS].sort(byId).map((l) => ({
        id: l.id,
        module: l.module,
        sub: l.sub ?? null,
        kind: l.kind,
        unit: l.unit,
        per: l.per,
        win: l.window ?? null,
        direction: l.direction,
        dflt: l.default,
        floor: String(l.floor),
        ceiling: String(l.ceiling),
        safety: Boolean(l.safety),
        levels: [...l.levels],
        source: l.source
      }))
    );
  });
});

describe('limits (MOD-23, MOD-24, MOD-31)', () => {
  it('keep each moved-in cap on its own screen (the ones kept in a settings table)', async () => {
    for (const l of LIMITS) {
      const [r] = await t.owner<{ has: boolean }>(
        `select public.module_limit_has_source($1) as has`,
        [l.id]
      );
      expect([l.id, r?.has]).toEqual([l.id, /^[a-z_]+_settings\./.test(l.source)]);
    }
  });

  it('read today’s caps unchanged, from where they are kept', async () => {
    expect(await value('ai_helper.questions_per_person_day')).toBe(20);
    expect(await value('impact_reports.min_group')).toBe(10);
    await t.owner(`update public.helper_settings set adult_daily = 30`);
    expect(await value('ai_helper.questions_per_person_day', org)).toBe(30);
    await expect(
      setLimit(ROOT, 'ai_helper.questions_per_person_day', 'platform', 40)
    ).rejects.toThrow(/its own screen/);
    for (const l of LIMITS)
      expect(await value(l.id)).toBe(
        l.id === 'ai_helper.questions_per_person_day' ? 30 : l.default
      );
  });

  it('narrow level by level, never widen, inside the bounds', async () => {
    const id = 'ai_helper.questions_per_person_day';
    await setLimit(ROOT, id, 'kind', 15, { kind: 'school' });
    expect(await value(id, org)).toBe(15);
    await expect(setLimit(ROOT, id, 'organisation', 18, { org })).rejects.toThrow(/level above/);
    await setLimit(ROOT, id, 'organisation', 12, { org });
    await expect(setLimit(ADMIN, id, 'unit', 14, { org, uk: 'class', u: cls })).rejects.toThrow(
      /level above/
    );
    await setLimit(ADMIN, id, 'unit', 8, { org, uk: 'class', u: cls });
    expect(await value(id, org)).toBe(12);
    expect(await value(id, org, 'class', cls)).toBe(8);
    const def = LIMIT_BY_ID.get(id);
    if (!def) throw new Error('no limit');
    expect(await value(id, org, 'class', cls)).toBe(
      effectiveLimit(def, { platform: 20, kind: 15, organisation: 12, unit: 8 })
    );
    await expect(setLimit(ROOT, id, 'kind', 201, { kind: 'club' })).rejects.toThrow(
      /between 0 and 200/
    );
    await expect(
      setLimit(ROOT, 'ai_helper.rand_platform_month', 'organisation', 100, { org })
    ).rejects.toThrow(/not set at organisation level/);
    // Clearing a level puts the one above back.
    await setLimit(ROOT, id, 'organisation', null, { org });
    expect(await value(id, org)).toBe(15);
  });

  it('only tighten safety limits', async () => {
    const id = 'ai_helper_children.questions_per_child_day';
    await expect(setLimit(ROOT, id, 'kind', 6, { kind: 'school' })).rejects.toThrow(
      /only be tightened/
    );
    await setLimit(ROOT, id, 'organisation', 3, { org });
    expect(await value(id, org)).toBe(3);
    // Raised on the helper's own screen, the value used stays at the safe default.
    await t.owner(`update public.helper_settings set child_daily = 40`);
    expect(await value(id)).toBe(5);
  });

  it('are set by owners above the organisation and its admin inside it, with the audit log', async () => {
    const id = 'build_together.people_per_room';
    await expect(setLimit(ADMIN, id, 'organisation', 4, { org })).rejects.toThrow(/only an owner/);
    await expect(setLimit(OTHER, id, 'unit', 4, { org, uk: 'class', u: cls })).rejects.toThrow(
      /admin/
    );
    await expect(
      setLimit(ADMIN, id, 'unit', 4, {
        org,
        uk: 'class',
        u: '00000000-0000-4000-8000-0000000000ff'
      })
    ).rejects.toThrow(/not part of this organisation/);
    await setLimit(ADMIN, id, 'unit', 3, { org, uk: 'class', u: cls });
    const [a] = await t.owner<{ action: string; reason: string }>(
      `select action, override_reason as reason from public.audit_log where action = 'modules.limit'`
    );
    expect(a).toEqual({ action: 'modules.limit', reason: 'Pilot settings for 2027' });
  });
});

describe('sub-switches (MOD-21)', () => {
  it('are on by default and off with their module', async () => {
    expect(await subOn('lessons.print_course', org)).toBe(true);
    expect(await subOn('price_list.project_kits', org)).toBe(true);
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'price_list', 'off', 'Not for this school')`,
      [org]
    );
    expect(await subOn('price_list.project_kits', org)).toBe(false);
    expect(await subOn('no.such', org)).toBe(false);
  });

  it('switch off by level: platform, kind, organisation, then a class', async () => {
    const id = 'editor.send_to_microbit';
    const set = (who: string, level: string, on: boolean | null, o: Record<string, string> = {}) =>
      t.as(
        who,
        `select public.set_module_sub($1, $2, $3, $4, $5, $6, $7, 'Pilot settings for 2027')`,
        [id, level, o['kind'] ?? null, o['org'] ?? null, o['uk'] ?? null, o['u'] ?? null, on]
      );
    await set(ROOT, 'kind', false, { kind: 'school' });
    expect(await subOn(id, org)).toBe(false);
    await set(ROOT, 'organisation', true, { org });
    expect(await subOn(id, org)).toBe(true);
    await set(ADMIN, 'unit', false, { org, uk: 'class', u: cls });
    expect(await subOn(id, org, 'class', cls)).toBe(false);
    expect(await subOn(id, org)).toBe(true);
    await expect(set(ADMIN, 'unit', true, { org, uk: 'class', u: cls })).rejects.toThrow(
      /only switched off/
    );
    await set(ROOT, 'platform', false);
    expect(await subOn(id, org)).toBe(false);
    expect(await subOn(id)).toBe(false);
  });
});

describe('previewing a change (MOD-28, migration 0190)', () => {
  const preview = async (id: string, level: string, kind: string | null, o: string | null) =>
    (
      await one(
        t.as<{ p: Record<string, number | null> }>(
          ROOT,
          `select public.module_limit_preview($1, $2, $3, $4) as p`,
          [id, level, kind, o]
        )
      )
    ).p;

  it('says how many organisations a level reaches and the values in use there now', async () => {
    const id = 'build_together.people_per_room';
    expect(await preview(id, 'platform', null, null)).toEqual({
      organisations: 1,
      set_now: null,
      above: null,
      now: 5
    });
    await setLimit(ROOT, id, 'kind', 4, { kind: 'school' });
    expect(await preview(id, 'kind', 'school', null)).toEqual({
      organisations: 1,
      set_now: 4,
      above: 5,
      now: 4
    });
    expect(await preview(id, 'kind', 'club', null)).toMatchObject({ organisations: 0, now: 5 });
    await setLimit(ROOT, id, 'organisation', 3, { org });
    expect(await preview(id, 'organisation', null, org)).toEqual({
      organisations: 1,
      set_now: 3,
      above: 4,
      now: 3
    });
    const sub = (
      await one(
        t.as<{ p: Record<string, unknown> }>(
          ROOT,
          `select public.module_sub_preview('lessons.counting', 'kind', 'school', null) as p`
        )
      )
    ).p;
    expect(sub).toEqual({ organisations: 1, set_now: null });
  });

  it('is for owners only', async () => {
    await expect(
      t.as(
        ADMIN,
        `select public.module_limit_preview('ai_helper.questions_platform_month', 'platform', null, null)`
      )
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ADMIN, `select public.module_sub_preview('lessons.counting', 'platform', null, null)`)
    ).rejects.toThrow(/only an owner/);
  });
});

describe('use against limits (MOD-27, migration 0191)', () => {
  interface Use {
    limit_id: string;
    organisation_id: string | null;
    used: string;
    cap: string;
  }
  const usage = async () =>
    (await t.as<Use>(ROOT, `select * from public.module_limit_usage()`)).map((r) => ({
      ...r,
      used: Number(r.used),
      cap: Number(r.cap)
    }));

  it('gives the platform month, each organisation’s fullest room, counts only', async () => {
    await t.owner(
      `insert into public.helper_month (month, questions, spend_cents)
       values (date_trunc('month', public.helper_today())::date, 17000, 41000)`
    );
    await t.owner(
      `insert into public.room_log (circle_kind, circle_id, organisation_id, class_id, peak_members)
       values ('class', $2, $1, $2, 2), ('class', $2, $1, $2, 4)`,
      [org, cls]
    );
    await setLimit(ROOT, 'build_together.people_per_room', 'organisation', 4, { org });
    const rows = await usage();
    expect(rows.find((r) => r.limit_id === 'ai_helper.questions_platform_month')).toMatchObject({
      organisation_id: null,
      used: 17000,
      cap: 20000
    });
    expect(rows.find((r) => r.limit_id === 'ai_helper.rand_platform_month')).toMatchObject({
      used: 41000,
      cap: 50000
    });
    expect(rows.filter((r) => r.limit_id.startsWith('parent_'))).toHaveLength(6);
    expect(rows.filter((r) => r.limit_id === 'build_together.people_per_room')).toEqual([
      { limit_id: 'build_together.people_per_room', organisation_id: org, used: 4, cap: 4 }
    ]);
  });

  it('is for owners only', async () => {
    await expect(t.as(ADMIN, `select * from public.module_limit_usage()`)).rejects.toThrow(
      /only an owner/
    );
  });
});
