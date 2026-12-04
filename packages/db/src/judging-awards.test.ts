// Competitions CPT-4d (migration 0055; spec §4.3c, CP-24 to CP-27): judging panels and interview
// slots that avoid a team's runs, judges' rubrics with private notes and feedback, the head
// judges' deliberation, awards chosen by head judges, award certificates and the feedback a
// team's teacher sees after results.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
const HEAD = '00000000-0000-4000-8000-000000000014';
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

const rubric = (n: number) => JSON.stringify({ works: n, design: n, explain: n, teamwork: n });
const note = (
  judge: string,
  team: string | undefined,
  n: number,
  extra: (string | null)[] = [null, 'Strong base', 'Test it more']
) =>
  t.as(judge, `select public.save_judge_note($1, $2, $3::jsonb, $4, $5, $6)`, [
    comp,
    team,
    rubric(n),
    ...extra
  ]);
interface Judging {
  panels: { id: string; name: string }[];
  interviews: { panel: string; slot: number; name: string; starts_at: string }[];
  awards: { id: string; kind: string; team: string | null }[];
  mine: { team: string; notes: string | null }[];
}
const judging = async (who: string) =>
  (await one(t.as<{ j: Judging }>(who, `select public.competition_judging($1) as j`, [comp]))).j;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [REF]: 'ref@example.org',
    [HEAD]: 'head@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2; volunteer-training tests check the refusals).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, REF, HEAD]) await t.as(u, `select public.touch_adult()`);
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
  for (const u of [TEACHER, REF, HEAD])
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, u]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Show Day', 'Robot showcase.',
         'robot_showcase'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, REF]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, true)`, [comp, HEAD]);
  for (const name of ['Ant', 'Bee', 'Cat']) {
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

describe('judging and awards (CP-24 to CP-27)', () => {
  it("builds interview slots per panel that avoid a team's runs", async () => {
    await expect(
      t.as(REF, `select public.save_judging_panel($1, null, 'Panel A', 'Room 1')`, [comp])
    ).rejects.toThrow(/only the organiser/);
    const { id: a } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_judging_panel($1, null, 'Panel A', 'Room 1') as id`,
        [comp]
      )
    );
    await t.as(LEAD, `select public.save_judging_panel($1, null, 'Panel B', null)`, [comp]);
    await t.as(LEAD, `select public.set_judge_panel($1, $2, $3)`, [comp, REF, a]);
    await expect(
      t.as(LEAD, `select public.set_judge_panel($1, $2, $3)`, [comp, TEACHER, a])
    ).rejects.toThrow(/make them a judge first/);
    const start = new Date(Date.now() + 86_400_000);
    start.setUTCMinutes(0, 0, 0);
    // Ant runs at the start (5 minutes), so Ant's interview can't be in the first 10-minute slot.
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind, team_id, run)
       values ($1, 1, 1, $2, 'run', $3, 1)`,
      [comp, start.toISOString(), teams.Ant]
    );
    const { n } = await one(
      t.as<{ n: number }>(LEAD, `select public.build_judging_sessions($1, $2, 10) as n`, [
        comp,
        start.toISOString()
      ])
    );
    expect(n).toBe(3);
    const j = await judging(REF);
    expect(j.panels.map((p) => p.name)).toEqual(['Panel A', 'Panel B']);
    const ant = j.interviews.find((i) => i.name === 'Ant');
    expect(ant?.slot).toBe(2);
    expect(Date.parse(ant?.starts_at ?? '')).toBe(start.getTime() + 10 * 60_000);
    // Each panel has its share.
    const perPanel = j.panels.map((p) => j.interviews.filter((i) => i.panel === p.id).length);
    expect(perPanel.sort()).toEqual([1, 2]);
  });

  it('keeps notes private, flags judges far apart, refuses blocked words in feedback', async () => {
    await note(REF, teams.Ant, 5, ['Kept the wheels straight', 'Strong base', 'Test it more']);
    await note(HEAD, teams.Ant, 3);
    await note(REF, teams.Bee, 2);
    await expect(note(REF, teams.Bee, 2, [null, 'shit robot', null])).rejects.toThrow(
      /please rewrite/
    );
    await expect(
      t.as(REF, `select public.save_judge_note($1, $2, '{"works": 9}'::jsonb, null, null, null)`, [
        comp,
        teams.Cat
      ])
    ).rejects.toThrow(/from 0 to 5/);
    await expect(t.as(TEACHER, `select public.competition_judging($1)`, [comp])).rejects.toThrow(
      /don't judge/
    );
    // A judge sees only their own notes.
    expect((await judging(HEAD)).mine).toEqual([
      expect.objectContaining({ team: teams.Ant, notes: null })
    ]);
    await expect(
      t.as(REF, `select * from public.competition_deliberation($1)`, [comp])
    ).rejects.toThrow(/only head judges/);
    const rows = await t.as<{ team: string; total: number; spread: number; notes: string | null }>(
      HEAD,
      `select team, total, spread, notes from public.competition_deliberation($1)`,
      [comp]
    );
    expect(rows.filter((r) => r.team === 'Ant').map((r) => r.spread)).toEqual([8, 8]);
    expect(rows.find((r) => r.team === 'Ant' && r.total === 20)?.notes).toBe(
      'Kept the wheels straight'
    );
    expect(rows.find((r) => r.team === 'Bee')?.spread).toBe(0);
  });

  it('awards: head judges choose; results wait for them; certificates for the team; feedback after', async () => {
    const { id: award } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_special_award($1, 'teamwork', null, array['teamwork', 'explain']) as id`,
        [comp]
      )
    );
    await expect(
      t.as(LEAD, `select public.save_special_award($1, 'own', 'Best sex robot', array['design'])`, [
        comp
      ])
    ).rejects.toThrow(/another name/);
    await t.as(
      LEAD,
      `select public.save_special_award($1, 'own', 'Tidiest wiring', array['design'])`,
      [comp]
    );
    const tidy = (await judging(LEAD)).awards.find((a) => a.kind === 'own');
    if (!tidy) throw new Error('no award');
    await t.as(LEAD, `select public.remove_special_award($1)`, [tidy.id]);
    await note(REF, teams.Bee, 4, [null, 'Great teamwork', 'Label your wires']);
    await expect(
      t.as(REF, `select public.decide_special_award($1, $2)`, [award, teams.Bee])
    ).rejects.toThrow(/only a head judge/);
    await t.owner(
      `update public.competitions set closes_at = now() - interval '1 hour' where id = $1`,
      [comp]
    );
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/award is waiting/);
    await t.as(HEAD, `select public.decide_special_award($1, $2)`, [award, teams.Bee]);
    // Before results, the teacher sees no feedback.
    expect(await t.as(TEACHER, `select * from public.team_feedback($1)`, [comp])).toHaveLength(0);
    await t.as(LEAD, `select public.confirm_competition_results($1)`, [comp]);
    const awards = await t.owner<{ award_kind: string | null; team_name: string }>(
      `select award_kind, team_name from public.competition_awards
        where competition_id = $1 and award_kind is not null`,
      [comp]
    );
    expect(awards).toEqual([{ award_kind: 'teamwork', team_name: 'Bee' }]);
    const [withAward] = await t.owner<{ id: string }>(
      `select id from public.competition_awards where competition_id = $1 and award_kind = 'teamwork'`,
      [comp]
    );
    const { code } = await one(
      t.service<{ code: string }>(
        `select public.issue_competition_code($1, 'Sunrise Primary') as code`,
        [withAward?.id]
      )
    );
    const [v] = await t.anon<{ award_kind: string; place: number | null }>(
      `select * from public.verify_certificate($1)`,
      [code]
    );
    expect(v).toMatchObject({ award_kind: 'teamwork', place: null });
    const feedback = await t.as<{ team: string; strengths: string; awards: { kind: string }[] }>(
      TEACHER,
      `select team, strengths, awards from public.team_feedback($1)`,
      [comp]
    );
    const bee = feedback.filter((f) => f.team === 'Bee');
    expect(bee.map((f) => f.strengths)).toEqual(['Great teamwork']);
    expect(bee[0]?.awards).toEqual([{ kind: 'teamwork', name: null }]);
    expect(JSON.stringify(feedback)).not.toMatch(/ref@|head@/);
    await expect(
      t.as(HEAD, `select public.decide_special_award($1, null)`, [award])
    ).rejects.toThrow(/reopen them first/);
  });
});
