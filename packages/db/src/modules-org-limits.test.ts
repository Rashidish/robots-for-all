// Modules MOD-g2b (migration 0193; docs/specs/modules.md MOD-27, MOD-30): an organisation's admin
// sees each class's use against the limits a service reads per class and sets tighter values for
// its classes, never looser than the organisation's. Counts only; admins of the organisation only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let org: string;
let cls: string;

interface Row {
  limit_id: string;
  class_id: string;
  org_value: number;
  set_value: number | null;
  value: number;
  used: number | null;
  cap: number | null;
}
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const limits = () => t.as<Row>(ADMIN, `select * from public.org_module_limits($1)`, [org]);
const setClass = (who: string, id: string, v: number | null) =>
  t.as(
    who,
    `select public.set_module_limit($1, 'unit', null, $2, 'class', $3, $4, 'Grade 4A asks too many')`,
    [id, org, cls, v]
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
  for (const m of ['ai_helper', 'build_together']) {
    await t.as(ROOT, `select public.set_module_switch($1, true, 'On for the pilot test')`, [m]);
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, $2, 'on', 'On for the pilot test')`,
      [org, m]
    );
  }
});

describe("the organisation admin's limits (MOD-27, MOD-30)", () => {
  it('lists the per-class limits of modules on for the organisation, with use today', async () => {
    const rows = await limits();
    const ids = [...new Set(rows.map((r) => r.limit_id))].sort();
    expect(ids).toContain('ai_helper.questions_per_learner_class_day');
    expect(ids).toContain('build_together.people_per_room');
    expect(ids).not.toContain('build_together.room_minutes');
    expect(ids).not.toContain('ai_helper.questions_platform_month');
    await t.owner(
      `insert into public.helper_class_usage (class_id, day, asked)
                   values ($1, public.helper_today(), 4)`,
      [cls]
    );
    const helper = (await limits()).find(
      (r) => r.limit_id === 'ai_helper.questions_per_learner_class_day'
    );
    expect(helper).toMatchObject({ class_id: cls, used: 4, set_value: null });
  });

  it('sets a tighter value for a class, refuses a looser one, and clears it', async () => {
    const row = (await limits()).find((r) => r.limit_id === 'build_together.people_per_room');
    const orgValue = Number(row?.org_value);
    await setClass(ADMIN, 'build_together.people_per_room', orgValue - 1);
    expect(
      (await limits()).find((r) => r.limit_id === 'build_together.people_per_room')
    ).toMatchObject({ set_value: orgValue - 1, value: orgValue - 1 });
    await expect(setClass(ADMIN, 'build_together.people_per_room', orgValue + 1)).rejects.toThrow();
    await setClass(ADMIN, 'build_together.people_per_room', null);
    expect(
      (await limits()).find((r) => r.limit_id === 'build_together.people_per_room')
    ).toMatchObject({ set_value: null, value: orgValue });
  });

  it("is for the organisation's admin only", async () => {
    await expect(t.as(OTHER, `select * from public.org_module_limits($1)`, [org])).rejects.toThrow(
      /only the organisation/
    );
    await expect(setClass(OTHER, 'build_together.people_per_room', 2)).rejects.toThrow(
      /only the organisation/
    );
  });
});
