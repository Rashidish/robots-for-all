// Modules MOD-f3a (migration 0188; docs/specs/modules.md MOD-25, MOD-31): the AI helper enforces
// its caps through the module limits: the same values from its own screen, a class's tighter
// value set by the organisation's admin, and children's daily cap never above its safe default.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let cls: string;
let kid: string;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Take {
  allowed: boolean;
  reason: string | null;
  audience: string;
  grade_band: string | null;
  names: string[] | null;
}
const take = (adult: string | null, learner: string | null, onLesson = true) =>
  one(t.service<Take>(`select * from public.helper_take($1, $2, $3)`, [adult, learner, onLesson]));
const settings = (changes: Record<string, unknown>) =>
  t.as(ROOT, `select public.helper_settings_update($1::jsonb)`, [JSON.stringify(changes)]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  for (const u of [TEACHER, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.owner<{ enrol_token: string }>(`select enrol_token from public.classes where id = $1`, [cls])
  );
  ({ id: kid } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'robot', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
  await t.owner(
    `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
    [cls, kid]
  );
  await t.as(PARENT, `select public.set_helper_consent($1, true, '1.1')`, [kid]);
});

const classLimit = (id: string, value: number) =>
  t.as(
    TEACHER,
    `select public.set_module_limit($1, 'unit', null, $2, 'class', $3, $4, 'Grade 4B uses it less')`,
    [id, org, cls, value]
  );
const asks = async (adult: string | null, learner: string | null, n: number) => {
  for (let i = 0; i < n; i++) expect((await take(adult, learner)).allowed).toBe(true);
};

describe('the helper’s caps through the module limits (MOD-f3a)', () => {
  it('reads the values from the helper’s own screen, as before', async () => {
    await settings({ enabled: true, adult_daily: 3 });
    await asks(STRANGER, null, 3);
    expect(await take(STRANGER, null)).toMatchObject({ allowed: false, reason: 'daily_cap' });
  });

  it('uses a class’s tighter value per learner, set by the organisation’s admin', async () => {
    await settings({ enabled: true, children_enabled: true });
    await classLimit('ai_helper.questions_per_learner_class_day', 2);
    await asks(null, kid, 2);
    expect(await take(null, kid)).toMatchObject({ allowed: false, reason: 'class_cap' });
  });

  it('uses a class’s tighter daily cap for its children', async () => {
    await settings({ enabled: true, children_enabled: true, class_daily_per_learner: 50 });
    await classLimit('ai_helper_children.questions_per_child_day', 2);
    await asks(null, kid, 2);
    expect(await take(null, kid)).toMatchObject({ allowed: false, reason: 'daily_cap' });
  });

  it('never gives children more than 5 a day, even if the screen says more (safety)', async () => {
    await settings({
      enabled: true,
      children_enabled: true,
      child_daily: 50,
      class_daily_per_learner: 50
    });
    await asks(null, kid, 5);
    expect(await take(null, kid)).toMatchObject({ allowed: false, reason: 'daily_cap' });
  });
});

describe('questions per minute (MOD-g4bk, MOD-g4bl)', () => {
  const platformLimit = (id: string, value: number) =>
    t.as(
      OWNER,
      `select public.set_module_limit($1, 'platform', null, null, null, null, $2, 'Fewer questions a minute for now')`,
      [id, value]
    );

  it('lets an adult ask 10 a minute by default, then says to slow down', async () => {
    await settings({ enabled: true, adult_daily: 50 });
    await asks(STRANGER, null, 10);
    expect(await take(STRANGER, null)).toMatchObject({ allowed: false, reason: 'slow_down' });
    // Nothing else was counted: the day's count stays at 10.
    const [u] = await t.owner<{ asked: number }>(
      `select asked from public.helper_usage where subject = $1`,
      [STRANGER]
    );
    expect(u?.asked).toBe(10);
  });

  it('uses the platform value for adults, and a new minute starts again', async () => {
    await settings({ enabled: true });
    await platformLimit('ai_helper.questions_per_person_minute', 2);
    await asks(STRANGER, null, 2);
    expect(await take(STRANGER, null)).toMatchObject({ reason: 'slow_down' });
    // Another adult has their own minute.
    expect((await take(TEACHER, null)).allowed).toBe(true);
    await t.owner(`update public.helper_minute set minute = minute - interval '1 minute'`);
    expect((await take(STRANGER, null)).allowed).toBe(true);
  });

  it('refuses an adult value above 60', async () => {
    await expect(platformLimit('ai_helper.questions_per_person_minute', 61)).rejects.toThrow();
  });

  it('uses a class’s tighter value for its children, and never loosens it (safety)', async () => {
    await settings({ enabled: true, children_enabled: true });
    await classLimit('ai_helper_children.questions_per_child_minute', 1);
    await asks(null, kid, 1);
    expect(await take(null, kid)).toMatchObject({ allowed: false, reason: 'slow_down' });
    await expect(
      platformLimit('ai_helper_children.questions_per_child_minute', 11)
    ).rejects.toThrow();
  });

  it('counts only questions the helper takes', async () => {
    await settings({ enabled: true, adult_daily: 1 });
    await platformLimit('ai_helper.questions_per_person_minute', 2);
    await asks(STRANGER, null, 1);
    expect(await take(STRANGER, null)).toMatchObject({ reason: 'daily_cap' });
    expect(await take(STRANGER, null)).toMatchObject({ reason: 'daily_cap' });
  });
});

describe('rand per organisation per month (MOD-g4bt, migration 0572)', () => {
  const takeAt = (adult: string | null, learner: string | null, pageOrg: string | null) =>
    one(
      t.service<Take & { org: string | null }>(
        `select * from public.helper_take($1, $2, true, $3)`,
        [adult, learner, pageOrg]
      )
    );
  const spent = async () =>
    (
      await t.owner<{ spend_cents: number }>(
        `select spend_cents from public.helper_org_month where organisation_id = $1`,
        [org]
      )
    )[0]?.spend_cents ?? 0;

  it('counts against the organisation the asker belongs to; strangers count only for the platform', async () => {
    expect((await takeAt(TEACHER, null, null)).org).toBe(org);
    expect((await takeAt(null, kid, null)).org).toBe(org);
    expect((await takeAt(STRANGER, null, null)).org).toBeNull();
    // A page's organisation the asker isn't part of is ignored.
    expect((await takeAt(STRANGER, null, org)).org).toBeNull();

    await t.service(`select public.helper_record($1, 'adult', false, false, 40, $2)`, [
      TEACHER,
      org
    ]);
    await t.service(`select public.helper_record($1, 'adult', false, false, 2, null)`, [STRANGER]);
    expect(await spent()).toBe(40);
  });

  it('past the organisation’s month value its people get “budget”; others still ask', async () => {
    await settings({ enabled: true, children_enabled: true });
    await t.owner(
      `insert into public.helper_org_month (organisation_id, month, spend_cents)
       values ($1, date_trunc('month', public.helper_today())::date, 50000)`,
      [org]
    );
    expect(await takeAt(TEACHER, null, null)).toMatchObject({ allowed: false, reason: 'budget' });
    expect(await takeAt(null, kid, null)).toMatchObject({ allowed: false, reason: 'budget' });
    expect((await takeAt(STRANGER, null, null)).allowed).toBe(true);
    // The old three-argument call still works the same, through the default.
    expect((await take(STRANGER, null)).allowed).toBe(true);
  });
});
