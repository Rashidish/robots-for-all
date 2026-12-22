// Follow a team (migration 0378; event builder EV-71, EV-FO-b2): a signed-in adult who may see an
// event's leaderboard follows a team and gets its next run or match and its results in the in-app
// inbox, once each, nicknames only, never by WhatsApp, SMS or email.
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
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
let n = 0;
const nextId = () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;

interface TeamRow {
  id: string;
  name: string | null;
  school: string | null;
  following: boolean;
}
const teamsAs = async (who: string | null) => {
  const sql = `select public.event_follow_teams($1) as x`;
  const rows = who
    ? await t.as<{ x: TeamRow[] | null }>(who, sql, [comp])
    : await t.anon<{ x: TeamRow[] | null }>(sql, [comp]);
  return rows[0]?.x ?? null;
};
const follow = (who: string, id = team, on = true) =>
  t.as(who, `select public.follow_event_team($1, $2, $3)`, [comp, id, on]);
const queue = async () =>
  (await one(t.service<{ n: number }>(`select public.event_team_queue_notes() as n`))).n;
const inbox = async (who: string) =>
  (
    await t.owner<{ body: string }>(
      `select body from public.parent_messages where user_id = $1 and kind = 'event_team'
        order by created_at, body`,
      [who]
    )
  ).map((m) => JSON.parse(m.body) as Record<string, unknown>);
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

describe('follow a team (EV-71, EV-FO-b2)', () => {
  it('lists the teams for signed-in adults only, with whether they follow each', async () => {
    await expect(teamsAs(null)).rejects.toThrow();
    const teams = await teamsAs(FAN);
    expect(teams?.map((x) => x.name)).toEqual(['Ants', 'Bees']);
    expect(teams?.every((x) => !x.following)).toBe(true);
    await follow(FAN);
    expect((await teamsAs(FAN))?.find((x) => x.id === team)?.following).toBe(true);
    expect((await teamsAs(LEAD))?.find((x) => x.id === team)?.following).toBe(false);
    await expect(t.as(FAN, `select * from public.event_team_follows`)).rejects.toThrow();
    expect(
      (await one(t.as<{ n: number }>(FAN, `select public.my_event_team_follows() as n`))).n
    ).toBe(1);
    await follow(FAN, team, false);
    expect((await teamsAs(FAN))?.find((x) => x.id === team)?.following).toBe(false);
  });

  it('shows a name waiting for a moderator as its school, never the name', async () => {
    await t.owner(`update public.competition_teams set needs_check = true where id = $1`, [team]);
    const hidden = (await teamsAs(FAN))?.find((x) => x.id === team);
    expect(hidden).toMatchObject({ name: null, school: 'Sunrise Primary' });
    await follow(FAN);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind,
         team_id, run) values ($1, 1, 1, $2, 'run', $3, 1)`,
      [comp, inMinutes(10), team]
    );
    await queue();
    const [note] = await inbox(FAN);
    expect(note).toMatchObject({ n: 'run', name: null, school: 'Sunrise Primary' });
    expect(JSON.stringify(note)).not.toContain('Ants');
  });

  it('refuses when the leaderboard is hidden, the module is off, or the team is elsewhere', async () => {
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    expect(await teamsAs(FAN)).toBeNull();
    await expect(follow(FAN)).rejects.toThrow(/aren't shown/);
    await t.owner(`update public.competitions set visibility = 'public' where id = $1`, [comp]);
    await expect(
      t.as(FAN, `select public.follow_event_team($1, $2, true)`, [comp, comp])
    ).rejects.toThrow(/no such team/);
    await switchOff('event_follow');
    expect(await teamsAs(FAN)).toBeNull();
    await expect(follow(FAN)).rejects.toThrow(/switched off/);
  });

  it('is for adults: a learner can neither list nor follow', async () => {
    const asLearner = async (sql: string, params: unknown[]) => {
      const claims = JSON.stringify({
        role: 'authenticated',
        kind: 'learner',
        learner_id: learner,
        sv: 1
      });
      await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
      await t.db.exec('set role authenticated');
      try {
        return (await t.db.query<{ x: unknown }>(sql, params)).rows;
      } finally {
        await t.db.exec('reset role');
        await t.db.query(`select set_config('request.jwt.claims', '', false)`);
      }
    };
    expect((await asLearner(`select public.event_follow_teams($1) as x`, [comp]))[0]?.x).toBeNull();
    await expect(
      asLearner(`select public.follow_event_team($1, $2, true) as x`, [comp, team])
    ).rejects.toThrow(/adult/);
  });

  it('keeps to ten teams per event', async () => {
    const { class_id } = await one(
      t.owner<{ class_id: string }>(`select class_id from public.competition_teams where id = $1`, [
        team
      ])
    );
    for (let i = 0; i < 9; i++)
      await t.owner(
        `insert into public.competition_teams (competition_id, class_id, name) values ($1, $2, $3)`,
        [comp, class_id, `Team ${i}`]
      );
    const all = (await teamsAs(FAN)) ?? [];
    expect(all).toHaveLength(11);
    for (const x of all.slice(0, 10)) await follow(FAN, x.id);
    await expect(follow(FAN, all[10]?.id)).rejects.toThrow(/as many teams/);
    // Following one already followed again changes nothing.
    await follow(FAN, all[0]?.id);
  });
});

describe('the notes in the inbox (EV-FO-b2)', () => {
  it('tells of the next run, a scored run and confirmed results, once each and only after following', async () => {
    // A run scored before following isn't sent.
    await t.owner(
      `insert into public.competition_scores (id, competition_id, team_id, judge_id, run, time_ms,
         judged_at, received_at) values ($1, $2, $3, $4, 1, 50000, now(), now() - interval '1 hour')`,
      [nextId(), comp, team, LEAD]
    );
    await follow(FAN);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind,
         team_id, run) values
         ($1, 2, 1, $2, 'run', $3, 2), ($1, 2, 2, $4, 'run', $3, 3), ($1, 1, 1, $2, 'run', $5, 2)`,
      [comp, inMinutes(10), team, inMinutes(60), other]
    );
    expect(await queue()).toBe(1);
    expect(await queue()).toBe(0);
    await t.owner(
      `insert into public.competition_scores (id, competition_id, team_id, judge_id, run, time_ms,
         penalties, judged_at) values ($1, $2, $3, $4, 2, 41200, 1, now())`,
      [nextId(), comp, team, LEAD]
    );
    expect(await queue()).toBe(1);
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);
    expect(await queue()).toBe(1);
    const notes = await inbox(FAN);
    expect(notes.map((x) => x.n).sort()).toEqual(['confirmed', 'result', 'run']);
    expect(notes.find((x) => x.n === 'run')).toMatchObject({
      c: comp,
      name: 'Ants',
      school: 'Sunrise Primary',
      run: 2,
      table: 2
    });
    expect(notes.find((x) => x.n === 'result')).toMatchObject({
      run: 2,
      ms: 41200,
      penalties: 1,
      dnf: false
    });
    // Nobody else gets them, and they are never queued for WhatsApp, SMS or email.
    expect(await inbox(LEAD)).toEqual([]);
    const [d] = await t.owner<{ n: string }>(
      `select count(*)::text as n from public.parent_deliveries d
         join public.parent_messages m on m.id = d.message_id
        where m.kind = 'event_team' and d.channel <> 'inbox'`
    );
    expect(d?.n).toBe('0');
  });

  it('tells of the next match and how it went', async () => {
    await follow(FAN, other);
    const { id: match } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_matches (competition_id, stage, round, position, team_a,
           team_b) values ($1, 'knockout', 1, 1, $2, $3) returning id`,
        [comp, team, other]
      )
    );
    expect(await queue()).toBe(1);
    await t.owner(
      `update public.competition_matches set score_a = 3, score_b = 1, result = 'a',
              scored_at = now(), received_at = now() where id = $1`,
      [match]
    );
    expect(await queue()).toBe(1);
    const notes = await inbox(FAN);
    expect(notes.find((x) => x.n === 'match')).toMatchObject({ round: 1, name: 'Bees' });
    expect(notes.find((x) => x.n === 'match_result')).toMatchObject({
      outcome: 'lost',
      mine: 1,
      theirs: 3
    });
  });

  it('sends nothing while following is switched off, and forgets follows a month after the event', async () => {
    await follow(FAN);
    await switchOff('event_follow');
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind,
         team_id, run) values ($1, 1, 1, $2, 'run', $3, 1)`,
      [comp, inMinutes(5), team]
    );
    expect(await queue()).toBe(0);
    await t.owner(
      `update public.competitions set opens_at = now() - interval '40 days',
              closes_at = now() - interval '31 days' where id = $1`,
      [comp]
    );
    await queue();
    const [left] = await t.owner<{ n: string }>(
      `select count(*)::text as n from public.event_team_follows`
    );
    expect(left?.n).toBe('0');
  });

  it("is the service role's job only", async () => {
    await expect(t.as(FAN, `select public.event_team_queue_notes()`)).rejects.toThrow();
    await expect(t.anon(`select public.event_team_queue_notes()`)).rejects.toThrow();
  });
});
