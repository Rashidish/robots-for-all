// Competitions CPT-4b (migration 0052; spec §4.3a, CP-14 to CP-19): check-in, walk-ins, robot
// inspection before the first run, the run schedule, and the display for on deck and big screens.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const JUDGE = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let school: string;
let klass: string;
let comp: string;
const teams: Record<string, string> = {};

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const ALL = {
  size: true,
  battery: true,
  no_mains: true,
  no_coin_cells: true,
  safe_edges: true,
  own_work: true
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2; volunteer-training tests check the refusals).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, JUDGE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  ));
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email'
      where id = $1`,
    [school]
  );
  for (const u of [TEACHER, JUDGE])
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, u]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Robot Race', 'A line race.',
         'robot_timed'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
  for (const name of ['Bolts', 'Nuts', 'Gears']) {
    const { id: learner } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
        [`${name}-kid`]
      )
    );
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      learner
    ]);
    teams[name] = (
      await one(
        t.as<{ id: string }>(
          TEACHER,
          `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
          [comp, klass, name, `{${learner}}`]
        )
      )
    ).id;
  }
});

const eventDay = (user: string, walkIns = true, tables = 2) =>
  t.as(user, `select public.set_event_day($1, true, $2, $3, 120)`, [comp, walkIns, tables]);
const score = (team: string) =>
  t.as(JUDGE, `select public.save_judge_scores($1::jsonb)`, [
    JSON.stringify([
      {
        id: crypto.randomUUID(),
        competition: comp,
        team,
        run: 1,
        judged_at: new Date().toISOString(),
        time_ms: 9000
      }
    ])
  ]);

describe('event day (CP-14 to CP-19)', () => {
  it('only the organiser turns it on; judges check in and inspect; strangers can do neither', async () => {
    await expect(eventDay(JUDGE)).rejects.toThrow(/only the organiser/);
    await eventDay(LEAD);
    await t.as(JUDGE, `select public.check_in_team($1, 'here')`, [teams['Bolts']]);
    await t.as(JUDGE, `select public.check_in_team($1, 'absent')`, [teams['Nuts']]);
    await expect(
      t.as(STRANGER, `select public.check_in_team($1, 'here')`, [teams['Gears']])
    ).rejects.toThrow(/organisers and judges/);
    const day = await one(
      t.as<{ d: { teams: { name: string; checked_in: string | null }[]; organiser: boolean } }>(
        JUDGE,
        `select public.competition_event_day($1) as d`,
        [comp]
      )
    );
    expect(day.d.organiser).toBe(false);
    expect(day.d.teams.map((x) => [x.name, x.checked_in])).toEqual([
      ['Bolts', 'here'],
      ['Gears', null],
      ['Nuts', 'absent']
    ]);
  });

  it('a robot must pass inspection before its runs count', async () => {
    await eventDay(LEAD);
    await expect(score(teams['Bolts'] ?? '')).rejects.toThrow(/passed inspection/);
    await expect(
      t.as(JUDGE, `select public.inspect_robot($1, 'passed', $2::jsonb, null)`, [
        teams['Bolts'],
        JSON.stringify({ ...ALL, no_coin_cells: false })
      ])
    ).rejects.toThrow(/tick every item/);
    await expect(
      t.as(JUDGE, `select public.inspect_robot($1, 'fix', $2::jsonb, null)`, [
        teams['Bolts'],
        JSON.stringify({ ...ALL, no_coin_cells: false })
      ])
    ).rejects.toThrow(/what to fix/);
    await t.as(
      JUDGE,
      `select public.inspect_robot($1, 'fix', $2::jsonb, 'Swap the coin cell for AA')`,
      [teams['Bolts'], JSON.stringify({ ...ALL, no_coin_cells: false })]
    );
    await expect(score(teams['Bolts'] ?? '')).rejects.toThrow(/passed inspection/);
    await t.as(JUDGE, `select public.inspect_robot($1, 'passed', $2::jsonb, null)`, [
      teams['Bolts'],
      JSON.stringify(ALL)
    ]);
    await score(teams['Bolts'] ?? '');
    // Without event day, runs count as before (CPT-4).
    await t.as(LEAD, `select public.set_event_day($1, false, false, 1, 300)`, [comp]);
    await score(teams['Nuts'] ?? '');
  });

  it('walk-ins: a name only, when allowed; checked in on arrival', async () => {
    await eventDay(LEAD, false);
    await expect(
      t.as(JUDGE, `select public.add_walk_in_team($1, 'Sparks')`, [comp])
    ).rejects.toThrow(/walk-in/);
    await eventDay(LEAD, true);
    const { id } = await one(
      t.as<{ id: string }>(JUDGE, `select public.add_walk_in_team($1, 'Sparks') as id`, [comp])
    );
    const [row] = await t.owner<{ checked_in: string; class_id: string | null }>(
      `select checked_in, class_id from public.competition_teams where id = $1`,
      [id]
    );
    expect(row).toEqual({ checked_in: 'here', class_id: null });
    const judge = await one(
      t.as<{ teams: { name: string; inspection: string }[] }>(
        JUDGE,
        `select teams from public.judge_competition($1)`,
        [comp]
      )
    );
    expect(judge.teams.find((x) => x.name === 'Sparks')?.inspection).toBe('none');
  });

  it('the schedule: checked-in teams across tables with breaks; slots swap; the display shows names', async () => {
    await eventDay(LEAD, true, 2);
    for (const n of ['Bolts', 'Gears'])
      await t.as(LEAD, `select public.check_in_team($1, 'here')`, [teams[n]]);
    await expect(
      t.as(JUDGE, `select public.build_competition_schedule($1, now(), 2, 1, 1)`, [comp])
    ).rejects.toThrow(/only the organiser/);
    const start = new Date(Date.now() + 3_600_000).toISOString();
    const { n } = await one(
      t.as<{ n: number }>(LEAD, `select public.build_competition_schedule($1, $2, 2, 1, 1) as n`, [
        comp,
        start
      ])
    );
    expect(n).toBe(4); // two teams, two runs each; Nuts didn't check in
    const rows = await t.owner<{ arena: number; slot: number; kind: string; run: number | null }>(
      `select arena, slot, kind, run from public.competition_schedule order by arena, slot`
    );
    // Table 1: Bolts run 1, break, Bolts run 2; table 2: Gears run 1, break, Gears run 2.
    expect(rows.map((r) => `${r.arena}.${r.slot}:${r.kind}${r.run ?? ''}`)).toEqual([
      '1.1:run1',
      '1.2:break',
      '1.3:run2',
      '2.1:run1',
      '2.2:break',
      '2.3:run2'
    ]);
    await t.as(LEAD, `select public.swap_schedule_slots($1, 1, 1, 2, 1)`, [comp]);
    const display = await one(
      t.anon<{ d: { slots: { arena: number; slot: number; team: string | null }[] } }>(
        `select public.competition_display($1) as d`,
        [comp]
      )
    );
    expect(display.d.slots.filter((s) => s.slot === 1).map((s) => [s.arena, s.team])).toEqual([
      [1, 'Gears'],
      [2, 'Bolts']
    ]);
  });
});

describe("the template's checklist (EV-14, migration 0108)", () => {
  const CHECKLIST = {
    items: [
      { id: 'battery', label: 'Battery power only', kind: 'yes_no', fails: true },
      {
        id: 'width',
        label: 'Fits the 480 mm start zone',
        kind: 'measure',
        unit: 'mm',
        max: 480,
        fails: true
      },
      { id: 'decorated', label: 'Theme decoration', kind: 'yes_no', fails: false }
    ],
    attempts: 2
  };
  const inspect = (result: string, checks: unknown, reason: string | null = 'Make it narrower') =>
    t.as(JUDGE, `select public.inspect_robot($1, $2, $3::jsonb, $4)`, [
      teams['Bolts'],
      result,
      JSON.stringify(checks),
      reason
    ]);
  beforeEach(async () => {
    // The event's template carries a checklist, as a published template does (migration 0107).
    await t.owner(
      `update public.event_templates set scoring = $1::jsonb where id = 'timed-run' and version = 1`,
      [JSON.stringify({ inspection: CHECKLIST, boards: { boards: 2, per_board: 2 } })]
    );
    await eventDay(LEAD);
  });

  it('passes on the items that fail a robot, measures within limits, and limits attempts', async () => {
    await expect(inspect('passed', { battery: true, width: 500 }, null)).rejects.toThrow(
      /every item that fails it/
    );
    await expect(
      inspect('passed', { battery: true, size: true, width: 400 }, null)
    ).rejects.toThrow(/isn't on this event's checklist/);
    await inspect('fix', { battery: true, width: 500 });
    // The second inspection is the last: fix is no longer a choice.
    await expect(inspect('fix', { battery: true, width: 490 })).rejects.toThrow(/last inspection/);
    // Decoration is a note, not a reason to fail.
    await inspect('passed', { battery: true, width: 470, decorated: false }, null);
    const day = await one(
      t.as<{
        d: {
          rules: { inspection: unknown; boards: unknown };
          teams: { name: string; inspection: string; attempt: number; checks: unknown }[];
        };
      }>(JUDGE, `select public.competition_event_day($1) as d`, [comp])
    );
    expect(day.d.rules.inspection).toEqual(CHECKLIST);
    expect(day.d.rules.boards).toEqual({ boards: 2, per_board: 2 });
    expect(day.d.teams.find((x) => x.name === 'Bolts')).toMatchObject({
      inspection: 'passed',
      attempt: 2,
      checks: { battery: true, width: 470, decorated: false }
    });
  });
});
