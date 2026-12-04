// Competitions CPT-3 (migration 0049; spec §3, CP-1, CP-3): teams, leaderboards (who sees them,
// what they show, a parent hiding a nickname, provisional results) and official competitions.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const MOD = '00000000-0000-4000-8000-000000000002';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const OTHER_LEAD = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
const MANAGER = '00000000-0000-4000-8000-000000000003';
let t: TestDb;
let school: string;
let otherSchool: string;
let klass: string;
let otherClass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

async function org(lead: string, name: string, emis: string) {
  await t.as(lead, `select public.touch_adult()`);
  const { id } = await one(
    t.as<{ id: string }>(
      lead,
      `select public.register_organisation('school', $1, 'Gauteng', $2, null) as id`,
      [name, emis]
    )
  );
  return id;
}
const classIn = async (user: string, organisation: string, name: string) =>
  (
    await one(
      t.as<{ id: string }>(user, `select public.create_class($1, $2, '5-6', 'en') as id`, [
        organisation,
        name
      ])
    )
  ).id;

const save = (
  user: string,
  o: {
    id?: string | null;
    org?: string | null;
    cls?: string | null;
    name?: string;
    description?: string | null;
    entry?: string;
    visibility?: string;
    format?: string;
    world?: string | null;
  } = {}
) =>
  one(
    t.as<{ id: string }>(
      user,
      `select public.save_competition($1, $2, $3, $4, $5, $6::public.competition_format, $7,
         array['4-6'], $8::timestamptz, $9::timestamptz, 1, 3, $10,
         $11::public.competition_visibility) as id`,
      [
        o.id ?? null,
        o.org === undefined ? school : o.org,
        o.cls ?? null,
        o.name ?? 'Maze Cup',
        o.description ?? 'A maze race for Grade 5 and 6.',
        o.format ?? 'sim_challenge',
        o.world === undefined ? 'rhino-patrol' : o.world,
        inDays(-1),
        inDays(10),
        o.entry ?? 'own',
        o.visibility ?? 'entrants'
      ]
    )
  ).then((r) => r.id);

/** As a learner session (ADR-0013 claims). */
async function asLearner<T>(learner: string, sql: string): Promise<T[]> {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.owner(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.owner('set role authenticated');
  try {
    return await t.owner<T>(sql);
  } finally {
    await t.owner('reset role');
    await t.owner(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [MOD]: 'mod@example.org',
    [MANAGER]: 'manager@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_LEAD]: 'other@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MOD]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  school = await org(LEAD, 'Sunrise Primary', '700111222');
  otherSchool = await org(OTHER_LEAD, 'Hilltop Primary', '700333444');
  for (const u of [TEACHER, STRANGER, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  klass = await classIn(TEACHER, school, 'Grade 5A');
  otherClass = await classIn(OTHER_LEAD, otherSchool, 'Grade 6B');
});

async function learnerIn(cls: string, nickname: string, grade = 5) {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', $2) returning id`,
      [nickname, grade]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    cls,
    id
  ]);
  return id;
}

interface Ticket {
  ticket: string;
  format: string;
  world_id: string;
  maze_number: number;
  maze_size: number;
}
const start = (learner: string, id: string, savedAt = new Date().toISOString()) =>
  one(
    asLearner<Ticket>(
      learner,
      `select * from public.start_competition_entry('${id}', '${savedAt}'::timestamptz)`
    )
  );
const record = (ticket: string, status: string, timeMs: number, score: number | null = 10) =>
  one(
    t.service<{ entry: string; attempts: number; best: string }>(
      `select * from public.record_competition_entry($1, 'rhino-patrol', 'abc123', 'print(1)', $2,
         $3, $4, 0, 1.5, '{"sim":"rfa-sim/1"}'::jsonb)`,
      [ticket, status, timeMs, score]
    )
  );

interface Row {
  bracket: string;
  no_fee: boolean;
  place: number;
  kind: string;
  name: string | null;
  organisation: string | null;
  province: string | null;
  status: string;
  time_ms: number;
  mine: boolean;
  provisional: boolean;
}
const board = (comp: string) => `select * from public.competition_leaderboard('${comp}')`;
const enter = async (learner: string, comp: string, timeMs: number, score = 10) =>
  record((await start(learner, comp)).ticket, 'done', timeMs, score);
const verify = (org: string) =>
  t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email',
       quintile = 2 where id = $1`,
    [org]
  );

describe('leaderboards (§3)', () => {
  let comp: string;
  let zee: string;
  let amo: string;
  beforeEach(async () => {
    await verify(school);
    comp = await save(LEAD, { name: 'Patrol Cup', visibility: 'public', entry: 'own' });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    zee = await learnerIn(klass, 'Zee');
    amo = await learnerIn(klass, 'Amo', 3);
    await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
      zee,
      PARENT
    ]);
  });

  it('shows the best run per entrant, placed within its bracket, with nicknames and schools only', async () => {
    await enter(zee, comp, 20000);
    await enter(zee, comp, 12000);
    await enter(amo, comp, 15000);
    const rows = await t.anon<Row>(board(comp));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.name === 'Zee')).toMatchObject({
      bracket: '4-6',
      place: 1,
      kind: 'learner',
      organisation: 'Sunrise Primary',
      province: 'Gauteng',
      time_ms: 12000,
      no_fee: true,
      provisional: true,
      mine: false
    });
    expect(rows.find((r) => r.name === 'Amo')).toMatchObject({ bracket: 'R-3', place: 1 });
    const own = await asLearner<Row>(zee, board(comp));
    expect(own.find((r) => r.name === 'Zee')?.mine).toBe(true);
  });

  it('a parent hides their child on a public board: "Learner from <school>"', async () => {
    await enter(zee, comp, 12000);
    await expect(
      t.as(STRANGER, `select public.set_leaderboard_hidden($1, true)`, [zee])
    ).rejects.toThrow(/parent or guardian/);
    await t.as(PARENT, `select public.set_leaderboard_hidden($1, true)`, [zee]);
    const [row] = await t.anon<Row>(board(comp));
    expect(row).toMatchObject({ name: null, kind: 'learner', organisation: 'Sunrise Primary' });
    // On a board only the school sees, the nickname stays (classmates know each other).
    await t.owner(`update public.competitions set visibility = 'organisation' where id = $1`, [
      comp
    ]);
    const [inSchool] = await asLearner<Row>(amo, board(comp));
    expect(inSchool?.name).toBe('Zee');
  });

  it('follows the competition: entrants only are the entrants and their teachers', async () => {
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    await enter(zee, comp, 12000);
    await expect(t.anon(board(comp))).rejects.toThrow(/isn't shown/);
    await expect(t.as(STRANGER, board(comp))).rejects.toThrow(/isn't shown/);
    expect(await asLearner(zee, board(comp))).toHaveLength(1);
    expect(await t.as(TEACHER, board(comp))).toHaveLength(1);
    // A classmate who didn't enter doesn't see it.
    await expect(asLearner(amo, board(comp))).rejects.toThrow(/isn't shown/);
  });

  it('adults are never named', async () => {
    await t.owner(
      `update public.competitions set brackets = array['4-6', 'teachers'] where id = $1`,
      [comp]
    );
    const k = await one(
      t.as<Ticket>(TEACHER, `select * from public.start_competition_entry($1, now())`, [comp])
    );
    await record(k.ticket, 'done', 3000);
    const [row] = await t.anon<Row>(board(comp));
    expect(row).toMatchObject({ kind: 'adult', name: null, bracket: 'teachers' });
  });
});

describe('teams (§2, §3)', () => {
  let comp: string;
  let zee: string;
  let amo: string;
  let lu: string;
  beforeEach(async () => {
    await verify(school);
    comp = await save(LEAD, { name: 'Team Cup', visibility: 'public' });
    await t.owner(`update public.competitions set team_min = 2, team_max = 3 where id = $1`, [
      comp
    ]);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    zee = await learnerIn(klass, 'Zee');
    amo = await learnerIn(klass, 'Amo');
    lu = await learnerIn(klass, 'Lu');
  });
  const team = (user: string, name: string, members: string[], id: string | null = null) =>
    one(
      t.as<{ id: string }>(
        user,
        `select public.save_competition_team($1, $2, $3, $4, $5::uuid[]) as id`,
        [id, comp, klass, name, `{${members.join(',')}}`]
      )
    ).then((r) => r.id);

  it('a teacher makes a team from their class; its entries count once for the team', async () => {
    await expect(start(zee, comp)).rejects.toThrow(/for teams/);
    await expect(team(OTHER_LEAD, 'Bolts', [zee, amo])).rejects.toThrow(/don't teach/);
    await expect(team(TEACHER, 'Bolts', [zee])).rejects.toThrow(/2 to 3/);
    const bolts = await team(TEACHER, 'Bolts', [zee, amo]);
    await expect(team(TEACHER, 'Nuts', [amo, lu])).rejects.toThrow(/only one team/);
    await t.owner(`update public.competitions set max_attempts = 2 where id = $1`, [comp]);
    await enter(zee, comp, 9000);
    await enter(amo, comp, 8000);
    await expect(start(zee, comp)).rejects.toThrow(/no attempts left/);
    const rows = await t.anon<Row>(board(comp));
    expect(rows).toEqual([
      expect.objectContaining({ kind: 'team', name: 'Bolts', time_ms: 8000, place: 1 })
    ]);
    // Once it has entered, its members stay.
    await expect(team(TEACHER, 'Bolts', [zee, lu], bolts)).rejects.toThrow(/can't change/);
    await expect(
      t.as(TEACHER, `select public.remove_competition_team($1)`, [bolts])
    ).rejects.toThrow(/has entered/);
    const list = await t.as<{ name: string; nicknames: string[]; entered: boolean }>(
      TEACHER,
      `select name, nicknames, entered from public.competition_teams_list($1)`,
      [comp]
    );
    expect(list).toEqual([{ name: 'Bolts', nicknames: ['Amo', 'Zee'], entered: true }]);
  });

  it('a flagged team name waits for a moderator and is not shown until then', async () => {
    await team(TEACHER, 'Kill Bots', [zee, amo]);
    await enter(zee, comp, 9000);
    const [row] = await t.anon<Row>(board(comp));
    expect(row).toMatchObject({ kind: 'team', name: null, organisation: 'Sunrise Primary' });
    const waiting = await t.as<{ id: string; name: string }>(
      MOD,
      `select id, name from public.teams_to_moderate()`
    );
    expect(waiting.map((w) => w.name)).toEqual(['Kill Bots']);
    await expect(t.as(TEACHER, `select * from public.teams_to_moderate()`)).rejects.toThrow(
      /only a moderator/
    );
    await expect(
      t.as(TEACHER, `select public.rename_competition_team($1, 'Robo Rhinos')`, [waiting[0]?.id])
    ).rejects.toThrow(/organiser or a moderator/);
    await t.as(MOD, `select public.rename_competition_team($1, 'Robo Rhinos')`, [waiting[0]?.id]);
    const [after] = await t.anon<Row>(board(comp));
    expect(after?.name).toBe('Robo Rhinos');
    expect(await t.as(MOD, `select * from public.teams_to_moderate()`)).toEqual([]);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'competitions.team%'`
    );
    expect(audit.map((a) => a.action)).toEqual(['competitions.team_renamed']);
  });

  it('team competitions list the classes a teacher can enter', async () => {
    const list = await t.as<{ name: string; class_name: string }>(
      TEACHER,
      `select name, class_name from public.team_competitions()`
    );
    expect(list).toEqual([{ name: 'Team Cup', class_name: 'Grade 5A' }]);
    expect(await t.as(OTHER_LEAD, `select * from public.team_competitions()`)).toEqual([]);
  });
});

describe('official competitions (CP-1)', () => {
  const saveOfficial = (user: string, id: string | null = null, name = 'National Maze Day') =>
    one(
      t.as<{ id: string }>(
        user,
        `select public.save_official_competition($1, $2, 'Open to every learner.',
           'sim_challenge', 'rhino-patrol', array['R-3', '4-6', '7-9'], $3::timestamptz,
           $4::timestamptz, 1, 1, 3) as id`,
        [id, name, inDays(-1), inDays(5)]
      )
    ).then((r) => r.id);

  it('a competition manager sets one up; it is public and open to every learner', async () => {
    await expect(saveOfficial(LEAD)).rejects.toThrow(/competition manager/);
    const id = await saveOfficial(MANAGER);
    expect(await t.anon(`select * from public.competitions_list()`)).toEqual([]);
    await t.as(MANAGER, `select public.set_official_competition_status($1, 'open')`, [id]);
    const [listed] = await t.anon<{ name: string; organiser: string; visibility: string }>(
      `select name, organiser, visibility from public.competitions_list()`
    );
    expect(listed).toEqual({
      name: 'National Maze Day',
      organiser: 'Robots For All',
      visibility: 'public'
    });
    // Any learner may enter, from any school.
    const away = await learnerIn(otherClass, 'Away');
    await enter(away, id, 7000);
    const rows = await t.anon<Row>(board(id));
    expect(rows[0]).toMatchObject({ name: 'Away', organisation: 'Hilltop Primary' });
    // Only a draft changes.
    await expect(saveOfficial(MANAGER, id, 'Renamed')).rejects.toThrow(/only a draft/);
    const [mine] = await t.as<{ entrants: number; entries: number }>(
      MANAGER,
      `select entrants, entries from public.official_competitions()`
    );
    expect(mine).toEqual({ entrants: 1, entries: 1 });
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'competitions.official%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'competitions.official_saved',
      'competitions.official_open'
    ]);
  });
});
