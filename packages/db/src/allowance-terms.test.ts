// Allowances AL-b3 (migration 0563; docs/specs/allowances.md AL-8, AL-9, AL-16): term dates for
// term moves. With every grade of the allowance in use, a class moves to another grade only in a
// term's first days (or while it is new); learners stay with the class.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const SECOND = '00000000-0000-4000-8000-000000000012';
const MOM = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = (on = true, who = ROOT) =>
  t.as(who, `select public.set_allowances_on($1, 'The owner decided this today')`, [on]);
const makeClass = (who: string, name: string, band: string) =>
  one(
    t.as<{ id: string }>(who, `select public.create_class($1, $2, $3, 'en') as id`, [
      org,
      name,
      band
    ])
  ).then((r) => r.id);
let n = 0;
const addLearner = async (to: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, grade, gender) values ($1, 4, 'female') returning id`,
      [`Learner ${++n}`]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    to,
    id
  ]);
  return id;
};
const learners = async (c: string) =>
  Number(
    (
      await one(
        t.owner<{ n: string }>(
          `select count(*) as n from public.class_learners where class_id = $1`,
          [c]
        )
      )
    ).n
  );
const setLimit = (id: string, level: string, value: number | null, unit?: [string, string]) =>
  t.as(
    level === 'unit' ? ADMIN : ROOT,
    `select public.set_module_limit($1, $2, null, $3, $4, $5, $6, 'Allowance for the pilot')`,
    [id, level, level === 'platform' ? null : org, unit?.[0] ?? null, unit?.[1] ?? null, value]
  );
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [SECOND]: 'second@example.org',
    [MOM]: 'mom@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, SECOND, MOM]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'teacher')`,
    [org, SECOND]
  );
  cls = await makeClass(ADMIN, 'Grade 4A', '3-4');
});

const setTerms = (
  level: string,
  starts: string[] | null,
  windowDays: number | null = 14,
  who = ROOT,
  at = org
) =>
  t.as(who, `select public.set_allowance_terms($1, $2, $3, $4, 'Term dates for the pilot')`, [
    level,
    level === 'platform' ? null : at,
    starts,
    windowDays
  ]);
const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const ageClass = (c: string, days = 60) =>
  t.owner(
    `update public.classes set created_at = now() - make_interval(days => $2) where id = $1`,
    [c, days]
  );
const move = (c: string, band: string, who = ADMIN) =>
  t.as(who, `select public.move_class_grade($1, $2)`, [c, band]);
const band = async (c: string) =>
  (
    await one(
      t.owner<{ b: string }>(`select grade_band as b from public.classes where id = $1`, [c])
    )
  ).b;

describe('allowances: term dates for term moves (AL-b3)', () => {
  it('with no term dates, a class moves at any time (as before)', async () => {
    await switchOn();
    await ageClass(cls);
    await move(cls, '5-6');
    expect(await band(cls)).toBe('5-6');
  });

  it('outside a term start it is refused with the next start; inside it moves, learners stay (AL-8, AL-9)', async () => {
    await switchOn();
    await ageClass(cls);
    const learner = await addLearner(cls);
    await setTerms('platform', [day(-40), day(20)]);
    await expect(move(cls, '5-6')).rejects.toThrow(
      /can move to another grade at the start of a term: the next term starts on/
    );
    expect(await band(cls)).toBe('3-4');
    await setTerms('platform', [day(-3)]);
    await move(cls, '5-6');
    expect(await band(cls)).toBe('5-6');
    expect(await learners(cls)).toBe(1);
    const [still] = await t.owner<{ n: string }>(
      `select count(*) as n from public.class_learners where class_id = $1 and learner_id = $2`,
      [cls, learner]
    );
    expect(Number(still?.n)).toBe(1);
  });

  it('a window of days from each start; no start ahead says to ask the admin', async () => {
    await switchOn();
    await ageClass(cls);
    await setTerms('platform', [day(-10)], 7);
    await expect(move(cls, '5-6')).rejects.toThrow(/ask your admin when the next term starts/);
    await setTerms('platform', [day(-10)], 11);
    await move(cls, '5-6');
  });

  it('a new class may be put right at any time', async () => {
    await switchOn();
    await setTerms('platform', [day(-40)]);
    await move(cls, '5-6');
    expect(await band(cls)).toBe('5-6');
  });

  it('a school with room for another grade, or with allowances off, is not held to term dates', async () => {
    await setTerms('platform', [day(-40)]);
    await ageClass(cls);
    await move(cls, '5-6');
    await switchOn();
    await setLimit('accounts.grades_per_organisation', 'platform', 2);
    await move(cls, '7-9');
    expect(await band(cls)).toBe('7-9');
  });

  it("a school's own dates replace the platform's", async () => {
    await switchOn();
    await ageClass(cls);
    await setTerms('platform', [day(-2)]);
    await setTerms('organisation', [day(-40), day(30)]);
    await expect(move(cls, '5-6')).rejects.toThrow(/start of a term/);
    await setTerms('organisation', null);
    await move(cls, '5-6');
  });

  it("a club group's ages follow the same term rule", async () => {
    const { id: club } = await one(
      t.as<{ id: string }>(
        ADMIN,
        `select public.register_organisation('club', 'Robot Club', 'Limpopo', null, null) as id`
      )
    );
    await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [club]);
    const { id: group } = await one(
      t.as<{ id: string }>(
        ADMIN,
        `select public.create_class($1, 'Robot Club A', 'mixed', 'en') as id`,
        [club]
      )
    );
    await t.as(ADMIN, `select public.set_class_ages($1, 9, 11)`, [group]);
    await switchOn();
    await ageClass(group);
    await setTerms('platform', [day(-40)]);
    await expect(t.as(ADMIN, `select public.set_class_ages($1, 12, 14)`, [group])).rejects.toThrow(
      /start of a term/
    );
  });

  it("only the class's teachers or the school's admins move a school class", async () => {
    await expect(move(cls, '5-6', MOM)).rejects.toThrow(/only the class's teacher/);
    await expect(move(cls, '8-9')).rejects.toThrow(/no such grade/);
    await move(cls, '5-6', ADMIN);
  });

  it('only an owner sets term dates, with real values, audited; the list for owners only', async () => {
    await expect(setTerms('platform', [day(1)], 14, ADMIN)).rejects.toThrow(/only an owner/);
    await expect(setTerms('platform', [])).rejects.toThrow(/at least one day/);
    await expect(setTerms('platform', [day(1)], 61)).rejects.toThrow(/1 to 60 days/);
    await setTerms('platform', [day(5), day(1), day(5)]);
    const [list] = await t.as<{ starts: string[]; window_days: number }>(
      ROOT,
      `select starts::text[] as starts, window_days from public.allowance_terms_values()`
    );
    expect(list).toEqual({ starts: [day(1), day(5)], window_days: 14 });
    await expect(t.as(ADMIN, `select * from public.allowance_terms_values()`)).rejects.toThrow(
      /only an owner/
    );
    const audit = await t.owner(`select 1 from public.audit_log where action = 'allowances.terms'`);
    expect(audit).toHaveLength(1);
  });
});
