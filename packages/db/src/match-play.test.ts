// Competitions CPT-4c (migrations 0053, 0054; spec §4.3b, CP-20 to CP-22): match play. Groups
// by round robin, group tables with the competition's tie-breakers, a seeded knockout with byes and
// a third-place match, referees' results (no draws in a knockout), the bracket for viewers and the
// places for certificates.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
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

interface Match {
  id: string;
  stage: string;
  group: number | null;
  round: number;
  position: number;
  a: string | null;
  b: string | null;
  result: string | null;
}
interface Bracket {
  matches: Match[];
  tables: { group: number; team: string; points: number; place: number }[];
}
const bracket = async () =>
  (await one(t.anon<{ b: Bracket }>(`select public.competition_bracket($1) as b`, [comp]))).b;
const play = (match: Match, result: string, a = 1, b = 0, extra: Record<string, unknown> = {}) =>
  t.as(REF, `select public.save_match_results($1::jsonb)`, [
    JSON.stringify([
      {
        match: match.id,
        score_a: a,
        score_b: b,
        result,
        scored_at: new Date().toISOString(),
        ...extra
      }
    ])
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [REF]: 'ref@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2; volunteer-training tests check the refusals).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, REF]) await t.as(u, `select public.touch_adult()`);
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
  for (const u of [TEACHER, REF])
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, u]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Sumo Cup', 'Robot sumo.',
         'robot_match'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, REF]);
  for (const name of ['Ant', 'Bee', 'Cat', 'Dog', 'Eel']) {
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

describe('match play (CP-20 to CP-22)', () => {
  it('knockout only: 5 teams make a bracket of 8 with byes to the top seeds; places from the final', async () => {
    await t.as(LEAD, `select public.set_match_rules($1, 0, 2, true, array['points'], 3, 1)`, [
      comp
    ]);
    await expect(t.as(REF, `select public.draw_knockout($1)`, [comp])).rejects.toThrow(
      /only the organiser/
    );
    await t.as(LEAD, `select public.draw_knockout($1)`, [comp]);
    let b = await bracket();
    const first = b.matches.filter((m) => m.stage === 'knockout' && m.round === 1);
    expect(first).toHaveLength(4);
    expect(first.filter((m) => m.result === 'bye')).toHaveLength(3);
    // The byes went straight through to round 2.
    expect(
      b.matches.filter((m) => m.round === 2 && m.stage === 'knockout' && m.a && m.b)
    ).toHaveLength(1);
    const real = first.find((m) => m.result === null);
    if (!real) throw new Error('no match');
    await expect(play(real, 'draw', 1, 1)).rejects.toThrow(/needs a winner/);
    await play(real, 'a', 2, 1);
    // Play every match that has both teams until the final is done.
    for (let i = 0; i < 6; i++) {
      b = await bracket();
      const ready = b.matches.find((m) => m.stage !== 'group' && m.a && m.b && !m.result);
      if (!ready) break;
      await play(ready, 'a', 3, 0);
    }
    b = await bracket();
    const final = b.matches.find((m) => m.stage === 'knockout' && m.round === 3);
    const third = b.matches.find((m) => m.stage === 'third');
    expect(final?.result).toBe('a');
    expect(third?.result).toBe('a');
    await t.owner(
      `update public.competitions set opens_at = now() - interval '3 days',
         closes_at = now() - interval '1 hour' where id = $1`,
      [comp]
    );
    await t.as(LEAD, `select public.confirm_competition_results($1)`, [comp]);
    const places = await t.owner<{ team_name: string; place: number | null }>(
      `select team_name, place from public.competition_awards order by place nulls last, team_name`
    );
    expect(places.map((p) => [p.team_name, p.place])).toEqual([
      [final?.a, 1],
      [final?.b, 2],
      [third?.a, 3],
      ...places.slice(3).map((p) => [p.team_name, null])
    ]);
    expect(places).toHaveLength(5);
  });

  it('groups: round robin, a table by the tie-breakers, then the knockout seeded from it', async () => {
    await t.as(
      LEAD,
      `select public.set_match_rules($1, 1, 2, false, array['points', 'scored'], 3, 1)`,
      [comp]
    );
    const { n } = await one(
      t.as<{ n: number }>(LEAD, `select public.draw_match_groups($1) as n`, [comp])
    );
    expect(n).toBe(10); // 5 teams: everyone plays everyone once
    await expect(t.as(LEAD, `select public.draw_knockout($1)`, [comp])).rejects.toThrow(
      /finish every group match/
    );
    const b = await bracket();
    // Ant wins all; everything else is a draw.
    for (const m of b.matches) {
      if (m.a === 'Ant') await play(m, 'a', 2, 0);
      else if (m.b === 'Ant') await play(m, 'b', 0, 2);
      else await play(m, 'draw', 1, 1);
    }
    await expect(
      t.as(LEAD, `select public.set_match_rules($1, 0, 2, false, array['points'], 3, 1)`, [comp])
    ).rejects.toThrow(/rules can't change/);
    const after = await bracket();
    expect(after.tables[0]).toMatchObject({ team: 'Ant', points: 12, place: 1 });
    await t.as(LEAD, `select public.draw_knockout($1)`, [comp]);
    const ko = (await bracket()).matches.filter((m) => m.stage === 'knockout');
    expect(ko).toHaveLength(1); // two go through: the final
    expect(ko[0]?.a).toBe('Ant');
    await expect(t.as(LEAD, `select public.draw_match_groups($1)`, [comp])).rejects.toThrow(
      /have been played/
    );
  });

  it('disqualification: the other team wins, with a reason; strangers can’t referee', async () => {
    await t.as(LEAD, `select public.draw_knockout($1)`, [comp]);
    const m = (await bracket()).matches.find(
      (x) => x.stage === 'knockout' && x.a && x.b && !x.result
    );
    if (!m) throw new Error('no match');
    await expect(play(m, 'a', 0, 0, { dq: 'a', dq_reason: 'Coin cell found' })).rejects.toThrow(
      /disqualified team loses/
    );
    await play(m, 'b', 0, 0, { dq: 'a', dq_reason: 'Coin cell found' });
    const [row] = await t.owner<{ disqualified: string; dq_reason: string }>(
      `select disqualified, dq_reason from public.competition_matches where id = $1`,
      [m.id]
    );
    expect(row).toEqual({ disqualified: 'a', dq_reason: 'Coin cell found' });
    await expect(
      t.as(TEACHER, `select public.save_match_results($1::jsonb)`, [
        JSON.stringify([{ match: m.id, result: 'a', scored_at: new Date().toISOString() }])
      ])
    ).rejects.toThrow(/don't referee/);
    // A team is still made of one learner or more, and judges see the competition.
    const list = await t.as<{ name: string }>(
      REF,
      `select name from public.competitions_to_judge()`
    );
    expect(list).toEqual([{ name: 'Sumo Cup' }]);
  });
});
