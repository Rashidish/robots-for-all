// Competitions CPT-4d part 2 (migration 0056; spec §4.3c, CP-28): volunteer roles and training.
// A volunteer's work is refused until they have trained for the role, and for a role they don't
// hold; every answer must be right; organisers aren't asked to train.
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
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [REF]: 'ref@example.org',
    [HEAD]: 'head@example.org'
  });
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

describe('volunteer roles and training (CP-28)', () => {
  it("refuses a volunteer's work until they pass the role's training; organisers needn't", async () => {
    await expect(note(REF, teams.Ant, 3)).rejects.toThrow(/finish the judge training/);
    await note(LEAD, teams.Ant, 3);
    const { ok: wrong } = await one(
      t.as<{ ok: boolean }>(
        REF,
        `select public.pass_volunteer_training('judge', '{0,0,0,0}') as ok`
      )
    );
    expect(wrong).toBe(false);
    const { ok } = await one(
      t.as<{ ok: boolean }>(
        REF,
        `select public.pass_volunteer_training('judge', '{1,0,2,1}') as ok`
      )
    );
    expect(ok).toBe(true);
    await note(REF, teams.Ant, 4);
    expect(
      await t.as<{ role: string }>(REF, `select role from public.my_volunteer_training()`)
    ).toEqual([{ role: 'judge' }]);
    const vols = await t.as<{ display_name: string; trained: string[] }>(
      LEAD,
      `select display_name, trained from public.competition_volunteers($1)`,
      [comp]
    );
    expect(vols.map((v) => v.trained)).toContainEqual(['judge']);
  });

  it('only the organiser sets roles; a role taken away is refused even after training', async () => {
    await t.as(REF, `select public.pass_volunteer_training('judge', '{1,0,2,1}')`);
    await expect(
      t.as(REF, `select public.set_volunteer_roles($1, $2, array['judge'])`, [comp, REF])
    ).rejects.toThrow(/don't organise/);
    await t.as(LEAD, `select public.set_volunteer_roles($1, $2, array['referee'])`, [comp, REF]);
    await expect(note(REF, teams.Ant, 3)).rejects.toThrow(/judge training/);
    const roles = await t.as<{ role: string; allowed: boolean; trained: boolean }>(
      REF,
      `select role, allowed, trained from public.my_volunteer_roles($1)`,
      [comp]
    );
    expect(roles).toEqual([{ role: 'referee', allowed: false, trained: false }]);
    await expect(
      t.as(LEAD, `select public.set_volunteer_roles($1, $2, array['cook'])`, [comp, REF])
    ).rejects.toThrow();
    await expect(
      t.as(LEAD, `select public.pass_volunteer_training('cook', '{1}')`)
    ).rejects.toThrow(/no such role/);
  });
});
