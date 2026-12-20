// Learn your way counts (LW-c5, migration 0316): people by their way into lessons and their quiz
// level, learners on group paths, and lessons recorded by way and kind of organisation, counted
// per month into impact reports; never a person on their own.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let schoolLearner: string;
let clubLearner: string;
let club: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const tokenOf = async (cls: string) =>
  (
    await one(
      t.as<{ enrol_token: string }>(
        TEACHER,
        `select enrol_token from public.classes where id = $1`,
        [cls]
      )
    )
  ).enrol_token;
const enrol = async (cls: string, name: string) =>
  (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.0', 'female') as id`,
        [await tokenOf(cls), name]
      )
    )
  ).id;

interface Cell {
  measure: string;
  item: string | null;
  kind: string | null;
  user_type: string | null;
  value: string;
}
const cells = () =>
  t.owner<Cell>(
    `select measure, item, kind, user_type, value::text from public.stats_daily
      where measure like 'lw\\_%' and day = date_trunc('month', current_date)::date
      order by measure, item nulls first, kind nulls first, user_type nulls first`
  );

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const school = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  const cls = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5B', '5-6', 'en') as id`, [
      school.id
    ])
  );
  const clubOrg = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('club', 'Robot Club', null, null, null, false) as id`
    )
  );
  ({ id: club } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.create_class($1, 'Saturday club', 'mixed', 'en') as id`,
      [clubOrg.id]
    )
  ));
  schoolLearner = await enrol(cls.id, 'Thandi R');
  clubLearner = await enrol(club, 'Lwazi K');
});

describe('learn your way counts (LW-c5)', () => {
  it('counts ways, levels, paths and lessons, and replaces the month when built again', async () => {
    await t.as(TEACHER, `select public.set_class_path($1, 'robot-pet')`, [club]);
    // The club learner took the start quiz; the teacher chose For School.
    await t.owner(
      `insert into public.lesson_way_settings (learner_id, way, start_level) values ($1, null, 'builder')`,
      [clubLearner]
    );
    await t.owner(`insert into public.lesson_way_settings (user_id, way) values ($1, 'school')`, [
      TEACHER
    ]);
    const sheet = (learner: string, lesson: string, id: string, revoked = false) =>
      t.owner(
        `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
           built_working, recorded_at, revoked_at)
         values ($1, $2, $3, $3 || '-abc123', 100, '{true}', true, now(), $4)`,
        [id.padEnd(32, '0'), learner, lesson, revoked ? new Date().toISOString() : null]
      );
    await sheet(clubLearner, 'p1-crank-01', 'a1');
    await sheet(schoolLearner, 'p1-crank-01', 'b1');
    await sheet(schoolLearner, 'p1-crank-01', 'c1', true);

    await t.service(`select public.build_learn_your_way_stats()`);
    const expected = [
      {
        measure: 'lw_lessons',
        item: 'p1-crank-01',
        kind: 'school',
        user_type: 'school',
        value: '1'
      },
      { measure: 'lw_lessons', item: 'p1-crank-01', kind: 'you', user_type: 'club', value: '1' },
      { measure: 'lw_path_learners', item: 'robot-pet', kind: null, user_type: 'club', value: '1' },
      { measure: 'lw_start_level', item: null, kind: 'builder', user_type: 'club', value: '1' },
      { measure: 'lw_view', item: null, kind: 'school', user_type: 'adult', value: '1' },
      { measure: 'lw_view', item: null, kind: 'school', user_type: 'school', value: '1' },
      { measure: 'lw_view', item: null, kind: 'you', user_type: 'club', value: '1' }
    ];
    expect(await cells()).toEqual(expected);
    await t.service(`select public.build_stats()`);
    expect(await cells()).toEqual(expected);
  });

  it('is for the nightly job only', async () => {
    await expect(t.as(TEACHER, `select public.build_learn_your_way_stats()`)).rejects.toThrow(
      /permission/
    );
  });
});
