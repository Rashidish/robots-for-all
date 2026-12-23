// Reminders to the learner in the app (migration 0402; event builder EV-81, EV-ME-b): when the
// team comes on deck and when it is next, each member gets one notice in their in-app inbox and
// one banner. Made when a run is scored and when the learner's app asks; never twice; nothing for
// adults; off with My event.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const FAN = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;
let team: string;
let other: string;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
let n = 0;
const nextId = () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;

const asLearner = async <T>(who: string, sql: string, params: unknown[] = []): Promise<T[]> => {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
};
const schedule = (rows: [number, number, number, string | null, number][]) =>
  t.owner(
    `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind, team_id,
       run) select $1, (r->>0)::int, (r->>1)::int, now() + make_interval(mins => (r->>2)::int),
       case when r->>3 is null then 'break' else 'run' end, (r->>3)::uuid,
       case when r->>3 is null then null else (r->>4)::int end
       from jsonb_array_elements($2::jsonb) r`,
    [comp, JSON.stringify(rows)]
  );
const score = (id: string, run: number) =>
  t.owner(
    `insert into public.competition_scores (id, competition_id, team_id, judge_id, run, time_ms,
       judged_at) values ($1, $2, $3, $4, $5, 40000, now())`,
    [nextId(), comp, id, LEAD, run]
  );
const switchOff = (module: string) =>
  t.owner(
    `update public.module_kind_defaults set is_on = false where module = $1 and kind = 'school'`,
    [module]
  );
let learner2: string;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [FAN]: 'fan@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, FAN]) await t.as(u, `select public.touch_adult()`);
  const { id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  );
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email'
      where id = $1`,
    [school]
  );
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  const { id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  );
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Robot Day', 'Timed runs.',
         'robot_timed'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  const ids: string[] = [];
  for (const nick of ['Ant-kid', 'Bee-kid']) {
    const { id } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5)
         returning id`,
        [nick]
      )
    );
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      id
    ]);
    ids.push(id);
  }
  learner = ids[0] ?? '';
  learner2 = ids[1] ?? '';
  ({ id: team } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_competition_team(null, $1, $2, 'Ants', $3::uuid[]) as id`,
      [comp, klass, `{${ids[0]}}`]
    )
  ));
  ({ id: other } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_competition_team(null, $1, $2, 'Bees', $3::uuid[]) as id`,
      [comp, klass, `{${ids[1]}}`]
    )
  ));
});

interface Notice {
  id: number;
  event: string;
  name: string;
  kind: 'on_deck' | 'next';
  arena: number;
  run: number;
  read?: boolean;
}
const reminders = async (who: string) =>
  (
    await one(
      asLearner<{ x: { on: boolean; new: Notice[] } | null }>(
        who,
        `select public.my_event_reminders() as x`
      )
    )
  ).x;
const notices = async (who: string) =>
  (await one(asLearner<{ x: Notice[] | null }>(who, `select public.my_event_notices() as x`))).x;

describe('Reminders to the learner (EV-81)', () => {
  it('reminds on deck, then next, once each, as runs are scored', async () => {
    await t.as(LEAD, `select public.set_on_deck_teams($1, 2)`, [comp]);
    // Table 1: Bees run 1, Bees run 2, Bees run 3, then the Ants.
    await schedule([
      [1, 1, 5, other, 1],
      [1, 2, 10, other, 2],
      [1, 3, 15, other, 3],
      [1, 4, 20, team, 1]
    ]);
    // Three teams before the Ants: nothing yet, but the event is on.
    expect(await reminders(learner)).toEqual({ on: true, new: [] });
    await score(other, 1);
    // Two before: on deck, made by the score, shown once.
    let got = await reminders(learner);
    expect(got?.new.map((x) => [x.kind, x.arena, x.run, x.name])).toEqual([
      ['on_deck', 1, 1, 'Robot Day']
    ]);
    expect((await reminders(learner))?.new).toEqual([]);
    await score(other, 2);
    got = await reminders(learner);
    expect(got?.new.map((x) => x.kind)).toEqual(['next']);
    await score(other, 3);
    // Its turn: still the one You're next notice.
    expect((await reminders(learner))?.new).toEqual([]);
    const inbox = await notices(learner);
    expect(inbox?.map((x) => [x.kind, x.read])).toEqual([
      ['next', false],
      ['on_deck', false]
    ]);
    await asLearner(learner, `select public.read_my_event_notices()`);
    expect((await notices(learner))?.every((x) => x.read)).toBe(true);
  });

  it('reminds a team first in the queue when the app asks, with no score', async () => {
    await schedule([[1, 1, 10, team, 1]]);
    expect((await reminders(learner))?.new.map((x) => x.kind)).toEqual(['next']);
    // Only the Ants' members: the Bees' learner has no event run, and no notices.
    expect(await notices(learner2)).toEqual([]);
  });

  it('shows the banner only for fresh notices; the inbox keeps them all', async () => {
    await schedule([[1, 1, 10, team, 1]]);
    await t.owner(`select public.event_remind_team($1, $2)`, [comp, team]);
    await t.owner(
      `update public.learner_event_notices set at = now() - interval '20 minutes'
        where learner_id = $1`,
      [learner]
    );
    expect((await reminders(learner))?.new).toEqual([]);
    expect((await notices(learner))?.map((x) => x.kind)).toEqual(['next']);
  });

  it('is for the learner only, and off with My event', async () => {
    await schedule([[1, 1, 10, team, 1]]);
    expect(await one(t.as<{ x: unknown }>(FAN, `select public.my_event_reminders() as x`))).toEqual(
      { x: null }
    );
    expect(await one(t.as<{ x: unknown }>(FAN, `select public.my_event_notices() as x`))).toEqual({
      x: null
    });
    await expect(t.anon(`select public.my_event_reminders()`)).rejects.toThrow();
    await expect(
      t.as(FAN, `select public.event_remind_team($1, $2)`, [comp, team])
    ).rejects.toThrow();
    await expect(
      asLearner(learner, `select * from public.learner_event_notices`)
    ).rejects.toThrow();
    await switchOff('event_my_event');
    expect(await reminders(learner)).toEqual({ on: false, new: [] });
    expect(await notices(learner)).toEqual([]);
  });

  it('never stops a score being saved', async () => {
    await schedule([[1, 1, 10, team, 1]]);
    await score(team, 1);
    const { n } = await one(
      t.owner<{ n: number }>(
        `select count(*)::int as n from public.competition_scores where competition_id = $1`,
        [comp]
      )
    );
    expect(n).toBe(1);
  });
});
