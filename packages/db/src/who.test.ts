// Impact reporting IR-1 (migration 0037; spec docs/specs/impact-reporting.md §4.1, §5): gender
// (female or male, required on enrolment), age bands, places, and user types worked out.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let org: string;
let cls: string;
let token: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const enrol = async (nickname: string, gender: string | null = 'female') =>
  (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 4, 'robot', 'en', '1.0', $3) as id`,
        [token, nickname, gender]
      )
    )
  ).id;

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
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
  ({ enrol_token: token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  ));
});

describe('who (migration 0037)', () => {
  it('requires female or male on every enrolment, and nothing else', async () => {
    await expect(enrol('Thandi', null)).rejects.toThrow(/choose female or male/);
    await expect(enrol('Thandi', 'other')).rejects.toThrow();
    const id = await enrol('Thandi', 'female');
    expect(
      await t.owner(`select gender::text, age_band from public.learners where id = $1`, [id])
    ).toEqual([{ gender: 'female', age_band: null }]);
  });

  it('never lets anyone read the answer straight from the learners table', async () => {
    const id = await enrol('Thandi');
    await expect(
      t.as(PARENT, `select gender from public.learners where id = $1`, [id])
    ).rejects.toThrow(/permission denied/);
    await expect(t.as(TEACHER, `select age_band from public.learners`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('the parent and the class teacher can see and change it; nobody else', async () => {
    const id = await enrol('Thandi');
    expect(await t.as(PARENT, `select gender::text from public.learner_who($1)`, [id])).toEqual([
      { gender: 'female' }
    ]);
    await t.as(TEACHER, `select public.set_learner_who($1, 'male')`, [id]);
    expect(await t.as(PARENT, `select gender::text from public.learner_who($1)`, [id])).toEqual([
      { gender: 'male' }
    ]);
    await expect(t.as(STRANGER, `select * from public.learner_who($1)`, [id])).rejects.toThrow(
      /parent or teacher/
    );
    await expect(
      t.as(STRANGER, `select public.set_learner_who($1, 'female')`, [id])
    ).rejects.toThrow(/parent or teacher/);
  });

  it('lists existing learners without an answer, once, for their parent and teacher', async () => {
    const id = await enrol('Thandi');
    await t.owner(`update public.learners set gender = null where id = $1`, [id]);
    for (const who of [PARENT, TEACHER]) {
      expect(await t.as(who, `select nickname from public.learners_to_answer()`)).toEqual([
        { nickname: 'Thandi' }
      ]);
    }
    expect(await t.as(STRANGER, `select * from public.learners_to_answer()`)).toEqual([]);
    await t.as(PARENT, `select public.set_learner_who($1, 'female')`, [id]);
    expect(await t.as(TEACHER, `select * from public.learners_to_answer()`)).toEqual([]);
  });

  it('a school enrolment carries the teacher’s answer onto the new profile', async () => {
    const tokenText = 'b'.repeat(64);
    await t.service(
      `select public.create_pending_enrolment($1, $2, 4, '\\x01', 1, '\\x02', 1,
         encode(sha256(convert_to($3, 'UTF8')), 'hex'), 'male')`,
      [cls, TEACHER, tokenText]
    );
    await expect(
      t.service(
        `select public.create_pending_enrolment($1, $2, 4, '\\x01', 1, '\\x02', 1, $3, null)`,
        [cls, TEACHER, 'c'.repeat(64)]
      )
    ).rejects.toThrow(/choose female or male/);
    const { id } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.confirm_enrolment($1, 'Sipho', 'robot', 'en', '1.0', false) as id`,
        [tokenText]
      )
    );
    expect(await t.as(PARENT, `select gender::text from public.learner_who($1)`, [id])).toEqual([
      { gender: 'male' }
    ]);
  });

  it('a family child needs an age band too (§5.1)', async () => {
    await t.as(PARENT, `select public.create_family_group('en')`);
    await expect(
      t.as(
        PARENT,
        `select public.enrol_into_family('Lulu', 2, 'robot', 'en', '1.0', 'female', null)`
      )
    ).rejects.toThrow(/age band/);
    const { id } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_into_family('Lulu', 2, 'robot', 'en', '1.0', 'female', '7-9') as id`
      )
    );
    expect(
      await t.as(PARENT, `select gender::text, age_band from public.learner_who($1)`, [id])
    ).toEqual([{ gender: 'female', age_band: '7-9' }]);
  });

  it('adults answer for themselves; age band and province are optional', async () => {
    expect(await t.as(TEACHER, `select gender, age_band, province from public.my_who()`)).toEqual([
      { gender: null, age_band: null, province: null }
    ]);
    await expect(t.as(TEACHER, `select public.set_my_who(null)`)).rejects.toThrow(/female or male/);
    await t.as(TEACHER, `select public.set_my_who('female', '25-34', 'Gauteng')`);
    expect(
      await t.as(TEACHER, `select gender::text, age_band, province from public.my_who()`)
    ).toEqual([{ gender: 'female', age_band: '25-34', province: 'Gauteng' }]);
    await expect(t.as(TEACHER, `select public.set_my_who('male', '12-17')`)).rejects.toThrow();
  });

  it('a school gets a province, quintile and area from its admin; a club no quintile', async () => {
    await t.as(TEACHER, `select public.set_organisation_place($1, 'KwaZulu-Natal', 2, 'rural')`, [
      org
    ]);
    expect(
      await t.owner(
        `select province, quintile, area::text from public.organisations where id = $1`,
        [org]
      )
    ).toEqual([{ province: 'KwaZulu-Natal', quintile: 2, area: 'rural' }]);
    await expect(
      t.as(STRANGER, `select public.set_organisation_place($1, 'Gauteng')`, [org])
    ).rejects.toThrow(/admin/);
    const { id: club } = await one(
      t.as<{ id: string }>(
        TEACHER,
        `select public.register_organisation('club', 'Robot Club', null, null, null, false) as id`
      )
    );
    await expect(
      t.as(TEACHER, `select public.set_organisation_place($1, 'Gauteng', 1)`, [club])
    ).rejects.toThrow(/quintile/);
  });

  it('works out user types, for the reports only', async () => {
    const id = await enrol('Thandi');
    expect(
      await t.service(`select kind from public.learner_kinds where learner_id = $1`, [id])
    ).toEqual([{ kind: 'school' }]);
    expect(
      await t.service(`select kind from public.adult_kinds where user_id = $1`, [PARENT])
    ).toEqual([{ kind: 'parent' }]);
    expect(
      await t.service(`select kind from public.adult_kinds where user_id = $1`, [TEACHER])
    ).toEqual([{ kind: 'teacher' }]);
    await expect(t.as(TEACHER, `select * from public.learner_kinds`)).rejects.toThrow(
      /permission denied/
    );
  });
});
