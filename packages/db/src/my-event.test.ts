// My event (migration 0392; event builder EV-80, EV-83, EV-85, EV-ME-a): a learner in a registered
// team sees the team's next slot, counted in teams before them in the live queue, the whole
// programme and the organiser's other events to watch. Nicknames only; nothing for adults.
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
interface Next {
  arena: number;
  slot: number;
  run: number;
  planned: string;
  before: number;
  runs_left: number;
}
interface MyEvent {
  id: string;
  on_deck: number;
  venue: string | null;
  team: { id: string; name: string | null };
  next: Next | null;
  slots: { arena: number; slot: number; team: string | null; mine: boolean; done: boolean }[];
  watch: { id: string; name: string }[];
}
const myEvent = async (who: string, id = comp) =>
  (await one(asLearner<{ x: MyEvent | null }>(who, `select public.my_event($1) as x`, [id]))).x;
const myEvents = async (who: string) =>
  (
    await one(
      asLearner<{ x: { id: string; next: Next | null }[] | null }>(
        who,
        `select public.my_events() as x`
      )
    )
  ).x;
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

describe('My event (EV-80, EV-83)', () => {
  it("gives the team's next slot counted in teams before it, and drops scored runs", async () => {
    // Table 1: Bees, Ants (run 1), a break, Bees; table 2: Ants (run 2).
    await schedule([
      [1, 1, 5, other, 1],
      [1, 2, 10, team, 1],
      [1, 3, 15, null, 0],
      [1, 4, 20, other, 2],
      [2, 1, 30, team, 2]
    ]);
    let me = await myEvent(learner);
    expect(me?.team.name).toBe('Ants');
    expect(me?.on_deck).toBe(3);
    expect(me?.next).toMatchObject({ arena: 1, slot: 2, run: 1, before: 1, runs_left: 2 });
    expect(me?.slots).toHaveLength(5);
    expect(me?.slots.filter((s) => s.mine).map((s) => s.slot)).toEqual([2, 1]);
    // The Bees' run is scored: nobody is before the Ants.
    await score(other, 1);
    me = await myEvent(learner);
    expect(me?.next?.before).toBe(0);
    expect(me?.slots.find((s) => s.arena === 1 && s.slot === 1)?.done).toBe(true);
    // The Ants' first run is scored: the next one is on table 2.
    await score(team, 1);
    expect((await myEvent(learner))?.next).toMatchObject({ arena: 2, run: 2, runs_left: 1 });
    await score(team, 2);
    expect((await myEvent(learner))?.next).toBeNull();
  });

  it("lists the learner's events that are on, and only theirs", async () => {
    expect(await myEvents(learner)).toEqual([]);
    await schedule([[1, 1, 60, team, 1]]);
    const list = await myEvents(learner);
    expect(list?.map((x) => x.id)).toEqual([comp]);
    expect(list?.[0]?.next?.before).toBe(0);
    expect((await myEvents(learner2))?.map((x) => x.id)).toEqual([comp]);
    // A schedule days away isn't on yet.
    await t.owner(
      `update public.competition_schedule set starts_at = now() + interval '5 days'
      where competition_id = $1`,
      [comp]
    );
    expect(await myEvents(learner)).toEqual([]);
  });

  it('shows other teams by name only where the learner may see the leaderboard', async () => {
    await schedule([
      [1, 1, 5, other, 1],
      [1, 2, 10, team, 1]
    ]);
    expect((await myEvent(learner))?.slots.map((s) => s.team)).toEqual(['Bees', 'Ants']);
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    // No entry yet: the learner sees their own team only.
    const hidden = await myEvent(learner);
    expect(hidden?.slots.map((s) => s.team)).toEqual([null, 'Ants']);
    // A name waiting for a moderator never shows.
    await t.owner(`update public.competition_teams set needs_check = true where id = $1`, [team]);
    expect((await myEvent(learner))?.team.name).toBeNull();
  });

  it('is for learners in a team of the event, with the module on', async () => {
    await schedule([[1, 1, 10, team, 1]]);
    expect(await one(t.as<{ x: unknown }>(FAN, `select public.my_event($1) as x`, [comp]))).toEqual(
      { x: null }
    );
    expect(await one(t.as<{ x: unknown }>(FAN, `select public.my_events() as x`))).toEqual({
      x: null
    });
    await expect(t.anon(`select public.my_event($1)`, [comp])).rejects.toThrow();
    const { id: stranger } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Cat-kid', 'robot', 5)
         returning id`
      )
    );
    expect(await myEvent(stranger)).toBeNull();
    await switchOff('event_my_event');
    expect(await myEvent(learner)).toBeNull();
    expect(await myEvents(learner)).toEqual([]);
  });

  it("lists the organiser's other events on now to watch", async () => {
    await schedule([[1, 1, 10, team, 1]]);
    const { org } = await one(
      t.owner<{ org: string }>(
        `select organisation_id as org from public.competitions where id = $1`,
        [comp]
      )
    );
    const { id: second } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_competition(null, $1, null, 'Sumo Day', 'Matches.',
           'robot_timed'::public.competition_format, null, array['4-6'], $2::timestamptz,
           $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
        [org, inDays(-1), inDays(10)]
      )
    );
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [second]);
    expect((await myEvent(learner))?.watch).toEqual([]);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind)
       values ($1, 1, 1, now() + interval '20 minutes', 'break')`,
      [second]
    );
    // A break only isn't a run: the event isn't on until it has runs.
    expect((await myEvent(learner))?.watch).toEqual([]);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind, run)
       values ($1, 1, 2, now() + interval '25 minutes', 'run', 1)`,
      [second]
    );
    expect((await myEvent(learner))?.watch.map((w) => w.name)).toEqual(['Sumo Day']);
    // An event that asks for a Follow ticket isn't offered to watch (EV-FO-b3c).
    await t.owner(`update public.competitions set follow_ticket = true where id = $1`, [second]);
    expect((await myEvent(learner))?.watch).toEqual([]);
    await t.owner(`update public.competitions set follow_ticket = false where id = $1`, [second]);
    await switchOff('event_follow');
    expect((await myEvent(learner))?.watch).toEqual([]);
  });

  it('lets the organiser set the on deck count, 1 to 10', async () => {
    await schedule([[1, 1, 10, team, 1]]);
    expect(
      (await one(t.as<{ n: number }>(LEAD, `select public.event_on_deck_teams($1) as n`, [comp]))).n
    ).toBe(3);
    expect(
      (
        await one(
          t.as<{ n: number | null }>(FAN, `select public.event_on_deck_teams($1) as n`, [comp])
        )
      ).n
    ).toBeNull();
    await t.as(LEAD, `select public.set_on_deck_teams($1, 5)`, [comp]);
    expect((await myEvent(learner))?.on_deck).toBe(5);
    await expect(t.as(LEAD, `select public.set_on_deck_teams($1, 0)`, [comp])).rejects.toThrow(
      /1 to 10/
    );
    await expect(t.as(FAN, `select public.set_on_deck_teams($1, 2)`, [comp])).rejects.toThrow(
      /organiser/
    );
  });
});
