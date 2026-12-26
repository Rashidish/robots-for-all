// Notices to a team's adults (migration 0404; event builder EV-82, EV-ME-c1): the team's teachers
// and coaches and each member's parent get *On deck*, *You're next* (once the run is within two
// hours) and the day-before notice in their in-app inbox, once each; each adult can turn them
// off; the organiser sets the arrival and inspection times; never by WhatsApp, SMS or email yet.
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

interface Msg {
  user_id: string;
  learner_id: string | null;
  body: string;
}
// The Ants' notes (the teacher also teaches the Bees, and hears about them too).
const slotMessages = async (teamName = 'Ants') =>
  (
    await t.owner<Msg>(
      `select user_id, learner_id, body from public.parent_messages
        where kind::text = 'event_slot' order by created_at, user_id`
    )
  )
    .map((m) => ({ ...m, note: JSON.parse(m.body) as Record<string, unknown> }))
    .filter((m) => m.note.name === teamName);
const PARENT = FAN;
const guardian = () =>
  t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
    learner,
    PARENT
  ]);
// A day in South Africa a few days ahead, and the times on it.
const day = (plus: number) => {
  const d = new Date(Date.now() + plus * 86_400_000);
  return d.toISOString().slice(0, 10);
};
const at = (date: string, hhmm: string) => `${date}T${hhmm}:00+02:00`;
const dayBefore = (plus: number) => day(plus - 1);
const queue = async (now: string) =>
  (
    await one(
      t.service<{ n: number }>(`select public.event_slot_queue_notes($1::timestamptz) as n`, [now])
    )
  ).n;

describe("Notices to the team's adults (EV-82)", () => {
  it('tells the teacher and the parent on deck, then next, once each', async () => {
    await guardian();
    await t.as(LEAD, `select public.set_on_deck_teams($1, 2)`, [comp]);
    await schedule([
      [1, 1, 5, other, 1],
      [1, 2, 10, other, 2],
      [1, 3, 15, other, 3],
      [1, 4, 20, team, 1]
    ]);
    await score(other, 1);
    let got = await slotMessages();
    expect(got.map((m) => [m.user_id, m.note.n, m.note.staff, m.note.table, m.note.run])).toEqual(
      [
        [TEACHER, 'on_deck', true, 1, 1],
        [PARENT, 'on_deck', false, 1, 1]
      ].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    );
    // The parent's note is about their child (shown by nickname); the staff's about no child.
    expect(got.find((m) => m.user_id === PARENT)?.learner_id).toBe(learner);
    expect(got.find((m) => m.user_id === TEACHER)?.learner_id).toBeNull();
    expect(got.every((m) => m.body.length <= 300)).toBe(true);
    // The teacher hears about the Bees too, the Ants' parent doesn't.
    expect((await slotMessages('Bees')).map((m) => m.user_id)).toEqual([TEACHER]);
    await score(other, 2);
    await score(other, 3);
    await queue(new Date().toISOString());
    // The runs are planned minutes from now, so a run after midnight South African time also
    // brings the day-before notice (from 16:00 the day before; its own test below): left out here.
    got = (await slotMessages()).filter((m) => m.note.n !== 'day_before');
    expect(got.map((m) => m.note.n).sort()).toEqual(['next', 'next', 'on_deck', 'on_deck']);
    // Never queued for WhatsApp, SMS or email.
    const { ch } = await one(
      t.owner<{ ch: string | null }>(
        `select bool_or(public.next_parent_channel(id) is not null)::text as ch
           from public.parent_messages where kind::text = 'event_slot'`
      )
    );
    expect(ch).not.toBe('true');
  });

  it('waits for a run within two hours: the day before is its own notice', async () => {
    await guardian();
    const date = day(1);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind,
         team_id, run) values ($1, 2, 1, $2::timestamptz, 'run', $3, 1)`,
      [comp, at(date, '09:00'), team]
    );
    await t.owner(`select public.event_remind_team($1, $2)`, [comp, team]);
    // The learners' app may say next; the adults hear nothing until two hours before.
    expect(
      (await slotMessages()).filter((m) => m.note.n === 'next' || m.note.n === 'on_deck')
    ).toEqual([]);
  });

  it("sends the day-before notice from 16:00, once, with the organiser's times", async () => {
    await guardian();
    const date = day(3);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind,
         team_id, run) values ($1, 2, 1, $2::timestamptz, 'run', $3, 1),
                              ($1, 2, 2, $4::timestamptz, 'run', $3, 2)`,
      [comp, at(date, '09:00'), team, at(date, '11:00')]
    );
    await t.as(LEAD, `select public.set_event_day_before_times($1, 45, 20)`, [comp]);
    expect(await queue(at(dayBefore(3), '15:30'))).toBe(0);
    expect(await queue(at(dayBefore(3), '16:05'))).toBe(2);
    expect(await queue(at(dayBefore(3), '18:00'))).toBe(0);
    const got = await slotMessages();
    expect(got.map((m) => m.note.n)).toEqual(['day_before', 'day_before']);
    const note = got[0]?.note ?? {};
    expect([note.table, note.arrive, note.inspect]).toEqual([2, 45, 20]);
    expect(new Date(String(note.at)).toISOString()).toBe(new Date(at(date, '09:00')).toISOString());
    // Not the day before: nothing.
    await t.owner(`delete from public.event_slot_notes_sent`);
    expect(await queue(at(day(1), '17:00'))).toBe(0);
  });

  it('lets each adult turn the notices off', async () => {
    await guardian();
    expect(
      await one(t.as<{ x: unknown }>(PARENT, `select public.my_event_slot_notices() as x`))
    ).toEqual({ x: { off: false, email: true, count: 0, teams: true } });
    await t.as(PARENT, `select public.set_event_slot_notices(false)`);
    await schedule([[1, 1, 10, team, 1]]);
    await t.owner(`select public.event_remind_team($1, $2)`, [comp, team]);
    expect((await slotMessages()).map((m) => m.user_id)).toEqual([TEACHER]);
    expect(
      await one(t.as<{ x: unknown }>(PARENT, `select public.my_event_slot_notices() as x`))
    ).toEqual({ x: { off: true, email: true, count: 0, teams: true } });
    await t.as(PARENT, `select public.set_event_slot_notices(true)`);
    expect(
      (
        await one(
          t.as<{ x: { off: boolean } }>(PARENT, `select public.my_event_slot_notices() as x`)
        )
      ).x.off
    ).toBe(false);
    // A learner has no adult notices.
    expect(
      await one(asLearner<{ x: unknown }>(learner, `select public.my_event_slot_notices() as x`))
    ).toEqual({ x: null });
  });

  it('emails fresh notices once, unless email or the notices are off (EV-ME-c2)', async () => {
    await guardian();
    await schedule([[1, 1, 10, team, 1]]);
    await t.owner(`select public.event_remind_team($1, $2)`, [comp, team]);
    const mailDue = () =>
      t.service<{ id: string; email: string; nickname: string | null }>(
        `select id, email, nickname from public.event_slot_mail_due(25)`
      );
    let got = await mailDue();
    expect(got.map((m) => m.email).sort()).toEqual(['fan@example.org', 'teacher@example.org']);
    expect(got.find((m) => m.email === 'fan@example.org')?.nickname).toBe('Ant-kid');
    const first = got[0]?.id;
    await t.service(`select public.event_slot_mail_sent($1)`, [first]);
    expect((await mailDue()).map((m) => m.id)).not.toContain(first);
    // The parent keeps them in the inbox only; the teacher's notice goes stale after 30 minutes.
    await t.as(PARENT, `select public.set_event_slot_notices(true, false)`);
    expect(
      (
        await one(
          t.as<{ x: { email: boolean } }>(PARENT, `select public.my_event_slot_notices() as x`)
        )
      ).x.email
    ).toBe(false);
    await t.owner(
      `update public.parent_messages set created_at = now() - interval '31 minutes'
        where kind::text = 'event_slot'`
    );
    got = await mailDue();
    expect(got).toEqual([]);
    await expect(t.as(TEACHER, `select * from public.event_slot_mail_due(25)`)).rejects.toThrow();
  });

  it('is off with My event', async () => {
    await guardian();
    await switchOff('event_my_event');
    await schedule([[1, 1, 10, team, 1]]);
    await queue(new Date().toISOString());
    expect(await slotMessages()).toEqual([]);
  });

  it('lets only the organiser set the day-before times', async () => {
    expect(
      await one(t.as<{ x: unknown }>(LEAD, `select public.event_day_before_times($1) as x`, [comp]))
    ).toEqual({ x: { arrive: 30, inspect: null } });
    await t.as(LEAD, `select public.set_event_day_before_times($1, 60, null)`, [comp]);
    await expect(
      t.as(TEACHER, `select public.set_event_day_before_times($1, 10, 5)`, [comp])
    ).rejects.toThrow();
    await expect(
      t.as(LEAD, `select public.set_event_day_before_times($1, 300, null)`, [comp])
    ).rejects.toThrow();
    expect(
      await one(
        t.as<{ x: unknown }>(TEACHER, `select public.event_day_before_times($1) as x`, [comp])
      )
    ).toEqual({ x: null });
    await expect(t.as(FAN, `select public.event_slot_queue_notes()`)).rejects.toThrow();
  });
});
