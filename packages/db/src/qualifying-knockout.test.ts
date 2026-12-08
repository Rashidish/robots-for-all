// Event builder EV-e part 2b (migration 0109; spec EV-21, EV-22): a mission event's qualifying
// ranking with the template's tie-breakers, and its knockout by score (crossed, a tie replayed,
// then the better rank; a third-place match), worked out by the database from the judged runs.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
const REF2 = '00000000-0000-4000-8000-000000000014';
const OUTSIDER = '00000000-0000-4000-8000-000000000015';
let t: TestDb;
let comp: string;
const NAMES = ['Ants', 'Bees', 'Cogs', 'Dots', 'Eels'] as const;
const teams: Record<string, string> = {};

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
let n = 0;
const score = (team: string, counts: unknown, run: number, judge = REF) =>
  t.as(judge, `select public.save_judge_scores($1::jsonb)`, [
    JSON.stringify([
      {
        id: `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`,
        competition: comp,
        team: teams[team],
        run,
        counts,
        judged_at: new Date().toISOString()
      }
    ])
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [REF]: 'ref@example.org',
    [REF2]: 'ref2@example.org',
    [OUTSIDER]: 'outsider@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, REF, REF2, OUTSIDER])
    await t.as(u, `select public.touch_adult()`);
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
  for (const u of [TEACHER, REF, REF2])
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, u]);
  const { id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  );
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Mission Day', 'Robot missions.',
         'robot_missions'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, REF]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, REF2]);
  for (const name of NAMES) {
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
    const { id } = await one(
      t.as<{ id: string }>(
        TEACHER,
        `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
        [comp, klass, name, `{${learner}}`]
      )
    );
    teams[name] = id;
  }
  // The template's qualifying and knockout blocks (a published template's own scoring).
  await t.owner(
    `update public.event_templates set scoring = scoring || $1::jsonb where id = 'mission-day'`,
    [
      JSON.stringify({
        qualifying: {
          rounds: 3,
          rank_by: 'best',
          best_n: 1,
          tiebreak: ['total', 'fewest_penalties', 'lot']
        },
        knockout: { advance: 4, third_place: true }
      })
    ]
  );
});

const C60 = { block_in_zone: 4, robot_home: 1 }; // 40 + 10 + the 10 bonus
const C35 = { block_in_zone: 2, flag_raised: 1 };
const C25 = { flag_raised: 1, robot_home: 1 };
const C20 = { block_in_zone: 2 };
const C20P = { block_in_zone: 3, robot_touched: 2 }; // 30 − 10

interface Results {
  records: boolean;
  ranking: {
    name: string;
    rounds: (number | null)[];
    penalties: number;
    value: number;
    place: number;
    decided_by: string | null;
    category: string;
  }[];
  heats: {
    stage: number;
    slot: number;
    a_name: string | null;
    b_name: string | null;
    winner: string | null;
    decided_by: string | null;
    category: string;
  }[];
}
const results = async (who: string) =>
  (await one(t.as<{ r: Results }>(who, `select public.competition_event_results($1) as r`, [comp])))
    .r;
const heat = (stage: number, slot: number, a: number, b: number, ra?: number, rb?: number) =>
  t.as(LEAD, `select public.record_knockout_heat($1, '4-6', $2, $3, $4, $5, $6, $7)`, [
    comp,
    stage,
    slot,
    a,
    b,
    ra ?? null,
    rb ?? null
  ]);

async function qualify() {
  await score('Ants', C60, 1);
  await score('Ants', C35, 2);
  await score('Bees', C60, 1);
  await score('Bees', C25, 2);
  await score('Cogs', C35, 1);
  await score('Cogs', C20P, 2);
  await score('Dots', C35, 1);
  await score('Dots', C20, 2);
  await score('Eels', C20, 1);
  await eventDay();
}
// Event day on after the rounds (judging on event day needs a passed inspection, tested elsewhere).
const eventDay = () => t.as(LEAD, `select public.set_event_day($1, true, false, 1, 300)`, [comp]);

describe('the qualifying ranking (EV-21, migration 0109)', () => {
  it("ranks by best round, then the template's tie-breakers, and says which decided", async () => {
    await qualify();
    const r = await results(TEACHER);
    expect(r.records).toBe(false);
    expect(
      r.ranking.map((x) => [x.name, x.value, x.place, x.decided_by, x.penalties, x.rounds])
    ).toEqual([
      ['Ants', 60, 1, null, 0, [60, 35, null]],
      ['Bees', 60, 2, 'total', 0, [60, 25, null]],
      ['Dots', 35, 3, null, 0, [35, 20, null]],
      ['Cogs', 35, 4, 'fewest_penalties', 2, [35, 20, null]],
      ['Eels', 20, 5, null, 0, [20, null, null]]
    ]);
  });

  it('ranks by sum, and teams still level share a place without a draw by lot', async () => {
    await t.owner(
      `update public.event_templates
          set scoring = jsonb_set(scoring, '{qualifying}', $1::jsonb) where id = 'mission-day'`,
      [JSON.stringify({ rounds: 2, rank_by: 'sum', best_n: 1, tiebreak: ['highest_round'] })]
    );
    await score('Ants', C35, 1);
    await score('Ants', C25, 2);
    await score('Bees', C35, 1);
    await score('Bees', C25, 2);
    await score('Cogs', C60, 1);
    await eventDay();
    const r = await results(LEAD);
    expect(r.records).toBe(true);
    // Cogs's best round breaks the tie; Ants and Bees are level on everything and share 2nd.
    const rows = r.ranking.map((x) => [x.name, x.value, x.place, x.decided_by]);
    expect(rows[0]).toEqual(['Cogs', 60, 1, null]);
    // The first below Cogs says the best round decided; the one after it is level, so says none.
    expect(
      rows
        .slice(1)
        .map((x) => x.slice(0, 3))
        .sort()
    ).toEqual([
      ['Ants', 60, 2],
      ['Bees', 60, 2]
    ]);
    expect(rows.slice(1).map((x) => x[3])).toEqual(['highest_round', null]);
  });
});

describe('the knockout by score (EV-22, migration 0109)', () => {
  it('crosses the top four, replays a tie, then the better rank wins; third place', async () => {
    await qualify();
    let r = await results(LEAD);
    expect(r.heats.map((h) => [h.stage, h.slot, h.a_name, h.b_name])).toEqual([
      [4, 1, 'Ants', 'Cogs'],
      [4, 2, 'Bees', 'Dots'],
      [2, 1, null, null],
      [3, 1, null, null]
    ]);
    // Only the head judge or organiser records, and only heats whose teams are known.
    await expect(
      t.as(REF, `select public.record_knockout_heat($1, '4-6', 4, 1, 50, 40)`, [comp])
    ).rejects.toThrow(/head judge or organiser/);
    await expect(heat(2, 1, 50, 40)).rejects.toThrow(/aren't known yet/);
    await expect(heat(4, 1, 50, 40, 1, 2)).rejects.toThrow(/only a tied heat/);

    await heat(4, 1, 50, 40);
    await heat(4, 2, 30, 30);
    r = await results(LEAD);
    expect(r.heats[1]).toMatchObject({ winner: null, decided_by: 'replay' });
    await heat(4, 2, 30, 30, 20, 20);
    r = await results(LEAD);
    expect(r.heats[1]).toMatchObject({ winner: teams.Bees, decided_by: 'rank' });
    expect(r.heats.map((h) => [h.stage, h.a_name, h.b_name])).toEqual([
      [4, 'Ants', 'Cogs'],
      [4, 'Bees', 'Dots'],
      [2, 'Ants', 'Bees'],
      [3, 'Dots', 'Cogs']
    ]);
    await heat(2, 1, 60, 70);
    await heat(3, 1, 45, 10);
    r = await results(TEACHER);
    expect(r.heats.map((h) => [h.stage, h.winner, h.decided_by])).toEqual([
      [4, teams.Ants, 'score'],
      [4, teams.Bees, 'rank'],
      [2, teams.Bees, 'score'],
      [3, teams.Dots, 'score']
    ]);
  });

  it('has no knockout without the block, and hides results from people who may not see them', async () => {
    await t.owner(
      `update public.event_templates set scoring = scoring - 'knockout' where id = 'mission-day'`
    );
    await qualify();
    expect((await results(LEAD)).heats).toEqual([]);
    await t.owner(`update public.competitions set visibility = 'organisation' where id = $1`, [
      comp
    ]);
    await expect(
      t.as(OUTSIDER, `select public.competition_event_results($1)`, [comp])
    ).rejects.toThrow(/aren't shown to you/);
  });
});

describe('ranking and knockout within each category (EV-11, EV-21, EV-22; migration 0119)', () => {
  it('ranks each category on its own and plays a knockout in each', async () => {
    // Dots and Eels are Grade 8 teams: they play in 7-9, the others in 4-6.
    await t.owner(
      `update public.learners set grade = 8 where nickname in ('Dots-kid', 'Eels-kid')`
    );
    await qualify();
    const r = await results(LEAD);
    expect(r.ranking.map((x) => [x.category, x.name, x.place])).toEqual([
      ['4-6', 'Ants', 1],
      ['4-6', 'Bees', 2],
      ['4-6', 'Cogs', 3],
      ['7-9', 'Dots', 1],
      ['7-9', 'Eels', 2]
    ]);
    // Three teams in 4-6 make a final of the top two; two in 7-9 make theirs.
    expect(r.heats.map((h) => [h.category, h.stage, h.a_name, h.b_name])).toEqual([
      ['4-6', 2, 'Ants', 'Bees'],
      ['7-9', 2, 'Dots', 'Eels']
    ]);
    await t.as(LEAD, `select public.record_knockout_heat($1, '7-9', 2, 1, 30, 45)`, [comp]);
    const after = await results(LEAD);
    expect(after.heats.map((h) => [h.category, h.winner])).toEqual([
      ['4-6', null],
      ['7-9', teams['Eels']]
    ]);
    await expect(
      t.as(LEAD, `select public.record_knockout_heat($1, '9-12', 2, 1, 30, 45)`, [comp])
    ).rejects.toThrow(/aren't known yet/);
  });
});
