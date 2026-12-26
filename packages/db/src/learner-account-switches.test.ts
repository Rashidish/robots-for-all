// Modules MOD-g4ag and MOD-g4ah (migration 0457): teachers and parents creating learner accounts
// are sub-switches of accounts, read for the platform, a kind, the organisation and the class.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const MOM = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let org: string;
let cls: string;
let token: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

let n = 0;
const request = () =>
  t.service(`select public.create_pending_enrolment($1, $2, 4, $3, 1, $4, 1, $5, 'female')`, [
    cls,
    TEACHER,
    Buffer.from([1, 2, 3]),
    Buffer.from([4, 5, 6]),
    String(++n).padStart(64, 'a')
  ]);
const enrol = (nickname: string) =>
  t.as(PARENT, `select public.enrol_child($1, $2, 4, 'robot', 'zu', '1.0', 'female')`, [
    token,
    nickname
  ]);
const familyChild = (nickname: string) =>
  t.as(MOM, `select public.enrol_into_family($1, 4, 'robot', 'zu', '1.0', 'female', '7-9')`, [
    nickname
  ]);
const off = (
  sub: string,
  at: { level: string; org?: string; kind?: string; unit?: string } = { level: 'platform' }
) =>
  t.owner(
    `insert into public.module_sub_values
       (sub, level, is_on, reason, organisation_id, org_kind, unit_kind, unit_id)
     values ($1, $2, false, 'Paused for testing', $3, $4, $5, $6)`,
    [sub, at.level, at.org ?? null, at.kind ?? null, at.unit ? 'class' : null, at.unit ?? null]
  );
const clear = (sub: string) =>
  t.owner(`delete from public.module_sub_values where sub = $1`, [sub]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [MOM]: 'mom@example.org'
  });
  for (const u of [TEACHER, PARENT, MOM]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'zu') as id`, [
      org
    ])
  ));
  ({ enrol_token: token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  ));
  await t.as(MOM, `select public.create_family_group('zu')`);
});

describe('new learner accounts as sub-switches of accounts (migration 0457)', () => {
  it('both are in the register mirror', async () => {
    expect(
      await t.owner(
        `select id, module, feature from public.module_subs
          where id in ('accounts.teacher_learners', 'accounts.parent_learners') order by id`
      )
    ).toEqual([
      { id: 'accounts.parent_learners', module: 'accounts', feature: 'parent_learners' },
      { id: 'accounts.teacher_learners', module: 'accounts', feature: 'teacher_learners' }
    ]);
  });

  it("teachers' requests stop for the platform, the school or the class; sent ones stay (MOD-g4ag)", async () => {
    await request();
    await off('accounts.teacher_learners');
    await expect(request()).rejects.toThrow(/adding learners is switched off/);
    // Parents still enrol from the class link, and the request already sent stays.
    await enrol('Rocket');
    const [{ waiting } = { waiting: 0 }] = await t.owner<{ waiting: number }>(
      `select count(*)::int as waiting from public.pending_enrolments where class_id = $1`,
      [cls]
    );
    expect(waiting).toBe(1);
    await clear('accounts.teacher_learners');
    await request();

    await off('accounts.teacher_learners', { level: 'organisation', org });
    await expect(request()).rejects.toThrow(/switched off/);
    await clear('accounts.teacher_learners');

    await off('accounts.teacher_learners', { level: 'unit', org, unit: cls });
    await expect(request()).rejects.toThrow(/switched off/);
    await clear('accounts.teacher_learners');
    await request();
  });

  it('parents add no new child from the link or in a family; linking and confirming carry on (MOD-g4ah)', async () => {
    await enrol('Rocket');
    await familyChild('Star');
    await off('accounts.parent_learners');
    await expect(enrol('Comet')).rejects.toThrow(/adding a new child is switched off/);
    await expect(familyChild('Moon')).rejects.toThrow(/adding a new child is switched off/);
    // Teachers' requests are the other switch.
    await request();
    await clear('accounts.parent_learners');

    // Off for family groups as a kind: schools carry on.
    await off('accounts.parent_learners', { level: 'kind', kind: 'family' });
    await expect(familyChild('Moon')).rejects.toThrow(/switched off/);
    await enrol('Comet');
    await clear('accounts.parent_learners');
    // Off for the school: family groups carry on.
    await off('accounts.parent_learners', { level: 'organisation', org });
    await expect(enrol('Nova')).rejects.toThrow(/switched off/);
    await familyChild('Sun');
    await clear('accounts.parent_learners');
    await enrol('Nova');
  });
});

describe('nicknames shown to classmates as a sub-switch of accounts (migration 0491, MOD-g4ak)', () => {
  const roster = async () => {
    const { class_code } = await one(
      t.owner<{ class_code: string }>(`select class_code from public.classes where id = $1`, [cls])
    );
    return t.service<{ nickname: string }>(`select nickname from public.sign_in_roster($1)`, [
      class_code
    ]);
  };

  it('is in the register mirror', async () => {
    expect(
      await t.owner(
        `select module, feature from public.module_subs where id = 'accounts.class_names'`
      )
    ).toEqual([{ module: 'accounts', feature: 'class_names' }]);
  });

  it('off for the platform, the school or the class, the class code lists no names; nicknames stay', async () => {
    await enrol('Rocket');
    expect(await roster()).toEqual([{ nickname: 'Rocket' }]);
    for (const at of [
      { level: 'platform' },
      { level: 'kind', kind: 'school' },
      { level: 'organisation', org },
      { level: 'unit', org, unit: cls }
    ]) {
      await off('accounts.class_names', at);
      expect(await roster()).toEqual([]);
      await clear('accounts.class_names');
    }
    // Off for family groups as a kind: the school's class still lists its names.
    await off('accounts.class_names', { level: 'kind', kind: 'family' });
    expect(await roster()).toEqual([{ nickname: 'Rocket' }]);
    // The nickname itself is kept.
    expect(
      await t.owner(`select count(*)::int as n from public.learners where nickname = 'Rocket'`)
    ).toEqual([{ n: 1 }]);
  });
});
