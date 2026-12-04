// Competitions CPT-4 (migration 0050; spec §4.3, CP-7, CP-8): judges, judged real-robot runs sent
// from phones (once each), the two-judge rule and head judges, and judged runs on leaderboards.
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
let klass: string;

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
  // Volunteers have done their training (CPT-4d part 2; volunteer-training tests check the refusals).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MOD]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  school = await org(LEAD, 'Sunrise Primary', '700111222');
  await org(OTHER_LEAD, 'Hilltop Primary', '700333444');
  for (const u of [TEACHER, STRANGER, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  klass = await classIn(TEACHER, school, 'Grade 5A');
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
const verify = (org: string) =>
  t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email',
       quintile = 2 where id = $1`,
    [org]
  );

const JUDGE = STRANGER; // made a staff member of the school below

describe('real-robot events (CP-7, CP-8)', () => {
  let comp: string;
  let bolts: string;
  let nuts: string;
  beforeEach(async () => {
    await verify(school);
    comp = await save(LEAD, {
      name: 'Robot Race',
      format: 'robot_timed',
      world: null,
      visibility: 'public'
    });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const zee = await learnerIn(klass, 'Zee');
    const amo = await learnerIn(klass, 'Amo');
    const team = (name: string, members: string[]) =>
      one(
        t.as<{ id: string }>(
          TEACHER,
          `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
          [comp, klass, name, `{${members.join(',')}}`]
        )
      ).then((r) => r.id);
    // In a real-robot event a team can be one learner.
    bolts = await team('Bolts', [zee]);
    nuts = await team('Nuts', [amo]);
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, JUDGE]);
  });

  let n = 0;
  const score = (o: Record<string, unknown>) => ({
    id: `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`,
    competition: comp,
    team: bolts,
    run: 1,
    judged_at: new Date().toISOString(),
    ...o
  });
  const send = (user: string, scores: unknown[]) =>
    one(
      t.as<{ n: number }>(user, `select public.save_judge_scores($1::jsonb) as n`, [
        JSON.stringify(scores)
      ])
    ).then((r) => r.n);

  it('only judges score; a score sent twice is saved once; the board ranks time with penalties', async () => {
    await expect(send(JUDGE, [score({ time_ms: 9000 })])).rejects.toThrow(/don't judge/);
    await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
    const a = score({ time_ms: 9000, penalties: 1 });
    expect(await send(JUDGE, [a, score({ team: nuts, time_ms: 12000 })])).toBe(2);
    expect(await send(JUDGE, [a])).toBe(1);
    expect(
      (await t.owner<{ n: number }>(`select count(*)::int as n from public.competition_scores`))[0]
        ?.n
    ).toBe(2);
    const rows = await t.anon<Row & { flagged: boolean }>(board(comp));
    // Bolts: 9 s plus one 5-second penalty.
    expect(rows.map((r) => [r.name, r.time_ms, r.place])).toEqual([
      ['Nuts', 12000, 1],
      ['Bolts', 14000, 2]
    ]);
    const list = await t.as<{ name: string }>(
      JUDGE,
      `select name from public.competitions_to_judge()`
    );
    expect(list).toEqual([{ name: 'Robot Race' }]);
  });

  it('checks the team, the time and the window', async () => {
    await expect(
      send(LEAD, [score({ team: '00000000-0000-4000-8000-0000000000ff', time_ms: 1 })])
    ).rejects.toThrow(/isn't in this competition/);
    await expect(send(LEAD, [score({})])).rejects.toThrow(/needs its time/);
    await expect(
      send(LEAD, [
        score({ time_ms: 1, judged_at: new Date(Date.now() + 86_400_000).toISOString() })
      ])
    ).rejects.toThrow(/outside the competition/);
    expect(await send(LEAD, [score({ did_not_finish: true })])).toBe(1);
    const [row] = await t.anon<Row>(board(comp));
    expect(row).toMatchObject({ status: 'failed', time_ms: null });
  });

  it('one judge stands; two are averaged; far apart is flagged; a head judge decides', async () => {
    await t.as(LEAD, `select public.set_competition_two_judges($1, true)`, [comp]);
    await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
    await send(JUDGE, [score({ time_ms: 10000 })]);
    let [row] = await t.anon<Row & { flagged: boolean }>(board(comp));
    // One judge is enough (owner decision 2026-12-04): their score stands.
    expect(row).toMatchObject({ flagged: false, time_ms: 10000 });
    await send(LEAD, [score({ time_ms: 10400 })]);
    [row] = await t.anon<Row & { flagged: boolean }>(board(comp));
    expect(row).toMatchObject({ flagged: false, time_ms: 10200 });
    // A second run far apart: flagged until the head judge decides.
    await send(JUDGE, [score({ run: 2, time_ms: 8000 })]);
    await send(LEAD, [score({ run: 2, time_ms: 11000 })]);
    const scores = await t.as<{ flagged: boolean; run: number }>(
      LEAD,
      `select run, flagged from public.judge_scores_list($1)`,
      [comp]
    );
    expect(scores.filter((s) => s.run === 2).every((s) => s.flagged)).toBe(true);
    await expect(t.as(JUDGE, `select * from public.judge_scores_list($1)`, [comp])).rejects.toThrow(
      /only a head judge/
    );
    // The judge can't decide as head; the organiser can.
    await send(JUDGE, [score({ run: 2, time_ms: 8000, head: true })]);
    const judgeRow = await t.owner<{ head: boolean }>(
      `select head from public.competition_scores where judge_id = $1 and run = 2`,
      [JUDGE]
    );
    expect(judgeRow[0]?.head).toBe(false);
    await send(LEAD, [score({ run: 2, time_ms: 9000, head: true })]);
    [row] = await t.anon<Row & { flagged: boolean }>(board(comp));
    expect(row).toMatchObject({ flagged: false, time_ms: 9000 });
  });

  it('official events ask for a second judge, which can be turned off; four showcase criteria', async () => {
    const [c] = await t.owner<{ two_judges: boolean }>(
      `insert into public.competitions (official, name, format, brackets, opens_at, closes_at,
         entry, visibility, invite_code, status)
       values (true, 'National Showcase', 'robot_showcase', array['4-6'], now() - interval '1 day',
         now() + interval '1 day', 'open', 'public', 'BCDFGHJK', 'open') returning two_judges`
    );
    expect(c?.two_judges).toBe(true);
    // Only one judge at the venue: the second judge can be turned off, by whoever runs it.
    await expect(
      t.as(LEAD, `select public.set_competition_two_judges($1, false)`, [comp])
    ).resolves.toBeDefined();
    await t.owner(`update public.competitions set two_judges = false where official`);
    const [after] = await t.owner<{ two_judges: boolean }>(
      `select two_judges from public.competitions where official`
    );
    expect(after?.two_judges).toBe(false);
    const [audit] = await t.owner<{ after: unknown }>(
      `select after from public.audit_log where action = 'competitions.two_judges'`
    );
    expect(audit?.after).toEqual({ on: false });
    await t.owner(`update public.competitions set format = 'robot_showcase' where id = $1`, [comp]);
    await expect(
      send(LEAD, [score({ rubric: { works: 5, design: 4, explain: 9, teamwork: 3 } })])
    ).rejects.toThrow(/four criteria/);
    await send(LEAD, [score({ rubric: { works: 5, design: 4, explain: 3, teamwork: 3 } })]);
    const [row] = await t.anon<Row & { score: number }>(board(comp));
    expect(row?.score).toBe(15);
  });

  it('organisers choose judges from their own staff, audited', async () => {
    await expect(
      t.as(LEAD, `select public.set_competition_judge($1, $2, true, true)`, [comp, OTHER_LEAD])
    ).rejects.toThrow(/staff/);
    await t.as(LEAD, `select public.set_competition_judge($1, $2, true, true)`, [comp, JUDGE]);
    const choices = await t.as<{ user_id: string; judge: boolean; head: boolean }>(
      LEAD,
      `select user_id, judge, head from public.competition_judge_choices($1)`,
      [comp]
    );
    expect(choices.find((c) => c.user_id === JUDGE)).toMatchObject({ judge: true, head: true });
    const [j] = await t.as<{ head: boolean; teams: { name: string; members: string[] }[] }>(
      JUDGE,
      `select head, teams from public.judge_competition($1)`,
      [comp]
    );
    expect(j?.head).toBe(true);
    expect(j?.teams.map((x) => [x.name, x.members])).toEqual([
      ['Bolts', ['Zee']],
      ['Nuts', ['Amo']]
    ]);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'competitions.judge%'`
    );
    expect(audit.map((a) => a.action)).toEqual(['competitions.judge_set']);
  });
});
