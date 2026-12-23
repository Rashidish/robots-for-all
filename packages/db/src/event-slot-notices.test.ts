// Notices to the team's adults (migration 0395; event builder EV-82, EV-ME-c): the team's teachers
// and each member's parent get On deck, You're next and a day-before notice in their inbox, queued
// by email only; once each; each adult can turn them off; off with My event.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const FAN = '00000000-0000-4000-8000-000000000031';
const MUM = '00000000-0000-4000-8000-000000000032';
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

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [FAN]: 'fan@example.org',
    [MUM]: 'mum@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, FAN, MUM]) await t.as(u, `select public.touch_adult()`);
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
  await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
    learner,
    MUM
  ]);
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

interface Note {
  c: string;
  n: 'on_deck' | 'next' | 'day_before';
  name: string | null;
  table?: number;
  run?: number;
  before?: number;
  at?: string;
  arrive?: string | null;
  inspection?: string | null;
  pass?: boolean;
}
const notes = async (who: string): Promise<Note[]> =>
  (
    await t.owner<{ body: string }>(
      `select body from public.parent_messages where user_id = $1 and kind = 'event_slot'
        order by created_at, id`,
      [who]
    )
  ).map((r) => JSON.parse(r.body) as Note);
const emails = async (who: string) =>
  (
    await t.owner<{ status: string }>(
      `select d.status from public.parent_deliveries d
         join public.parent_messages m on m.id = d.message_id
        where m.user_id = $1 and m.kind = 'event_slot' and d.channel = 'email'
        order by d.queued_at`,
      [who]
    )
  ).map((r) => r.status);
const job = async () =>
  (await one(t.service<{ n: number }>(`select public.event_slot_queue_notes() as n`))).n;

describe("Notices to the team's adults (EV-82)", () => {
  it("tells the team's teacher and its member's parent on deck, then next, once each", async () => {
    await t.as(LEAD, `select public.set_on_deck_teams($1, 2)`, [comp]);
    await schedule([
      [1, 1, 5, other, 1],
      [1, 2, 10, other, 2],
      [1, 3, 15, other, 3],
      [1, 4, 20, team, 1]
    ]);
    await score(other, 1);
    await score(other, 2);
    await score(other, 3);
    await job();
    for (const who of [TEACHER, MUM]) {
      const got = (await notes(who)).filter((x) => x.n !== 'day_before' && x.name === 'Ants');
      expect(got.map((x) => [x.n, x.name, x.table, x.run])).toEqual([
        ['on_deck', 'Ants', 1, 1],
        ['next', 'Ants', 1, 1]
      ]);
    }
    // The Bees' notes go to the teacher too (their class), never to the Ants' parent.
    expect((await notes(TEACHER)).some((x) => x.name === 'Bees')).toBe(true);
    expect((await notes(MUM)).some((x) => x.name === 'Bees')).toBe(false);
    // Nobody else, and no learner's name anywhere.
    expect(await notes(FAN)).toEqual([]);
    expect(JSON.stringify(await notes(MUM))).not.toContain('Ant-kid');
  });

  it('writes the day-before notice once, with the times and the pass for staff only', async () => {
    const arrive = inDays(0.5);
    await t.as(LEAD, `select public.set_event_arrival($1, $2, $3)`, [comp, arrive, arrive]);
    await schedule([[1, 1, 20 * 60, team, 1]]);
    expect(await job()).toBeGreaterThanOrEqual(2);
    expect(await job()).toBe(0);
    const [mum] = (await notes(MUM)).filter((x) => x.n === 'day_before');
    const [staff] = (await notes(TEACHER)).filter((x) => x.n === 'day_before');
    expect(mum?.pass).toBe(false);
    expect(staff?.pass).toBe(true);
    expect(mum?.table).toBe(1);
    expect(new Date(mum?.arrive ?? '').toISOString()).toBe(arrive);
    // Queued by email only.
    expect(await emails(MUM)).toEqual(['queued']);
    const channels = await t.owner<{ channel: string }>(
      `select distinct d.channel from public.parent_deliveries d
         join public.parent_messages m on m.id = d.message_id where m.kind = 'event_slot'`
    );
    expect(channels.map((r) => r.channel)).toEqual(['email']);
  });

  it('gives no day-before notice more than 24 hours ahead', async () => {
    await schedule([[1, 1, 30 * 60, team, 1]]);
    await job();
    expect(await notes(MUM)).toEqual([]);
  });

  it('lets each adult turn the notices off, and skips their queued email', async () => {
    await schedule([[1, 1, 20 * 60, team, 1]]);
    await job();
    expect(await emails(MUM)).toEqual(['queued']);
    expect(
      await one(t.as<{ x: unknown }>(MUM, `select public.my_event_slot_notices() as x`))
    ).toEqual({ x: { on: true, notes: 1 } });
    await t.as(MUM, `select public.set_event_slot_notices(false)`);
    expect(await emails(MUM)).toEqual(['skipped']);
    await t.owner(`delete from public.event_slot_notes_sent`);
    await job();
    expect((await notes(MUM)).length).toBe(1);
    expect((await notes(TEACHER)).length).toBe(2);
    await t.as(MUM, `select public.set_event_slot_notices(true)`);
    expect(
      await one(t.as<{ x: { on: boolean } }>(MUM, `select public.my_event_slot_notices() as x`))
    ).toMatchObject({ x: { on: true } });
  });

  it('is off with My event, and only the organiser sets the times', async () => {
    await schedule([[1, 1, 20 * 60, team, 1]]);
    await expect(
      t.as(TEACHER, `select public.set_event_arrival($1, null, null)`, [comp])
    ).rejects.toThrow();
    expect(
      await one(t.as<{ x: unknown }>(TEACHER, `select public.event_arrival($1) as x`, [comp]))
    ).toEqual({ x: null });
    await expect(t.as(FAN, `select public.event_slot_queue_notes()`)).rejects.toThrow();
    await switchOff('event_my_event');
    expect(await job()).toBe(0);
    expect(await notes(MUM)).toEqual([]);
  });
});
