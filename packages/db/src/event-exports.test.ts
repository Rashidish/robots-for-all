// Event builder EV-f part 2 (migration 0112; spec EV-27): the organiser's exports after an event.
// Only the organiser exports, each export is audited, learners appear by nickname, and counts of
// people below the minimum group size (10) are withheld, gender counts together.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
const REF2 = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;
let klass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [REF]: 'ref@example.org',
    [REF2]: 'ref2@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, REF, REF2]) await t.as(u, `select public.touch_adult()`);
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
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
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
  await t.owner(
    `update public.event_templates set scoring = coalesce(scoring, '{}') || $1::jsonb
      where id = 'mission-day'`,
    [
      JSON.stringify({
        awards: { place_names: ['Winner', 'First runner-up'], kinds: [], limit_per_team: 0 },
        exports: {
          files: ['team_list', 'results', 'winners', 'judging_panel', 'participation'],
          report: [
            { heading: 'Teams registered', fill: 'teams' },
            { heading: 'Girls taking part', fill: 'female' },
            { heading: 'Judges', fill: 'judges' }
          ]
        }
      })
    ]
  );
});

/** A team of girls and boys from the class, by nickname. */
const team = async (name: string, girls: number, boys: number) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.competition_teams (competition_id, class_id, name) values ($1, $2, $3)
       returning id`,
      [comp, klass, name]
    )
  );
  const kids: string[] = [];
  for (const [n, gender] of [
    ...Array.from({ length: girls }, () => 'female'),
    ...Array.from({ length: boys }, () => 'male')
  ].entries()) {
    const { id: l } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade, gender)
         values ($1, 'robot', 5, $2::public.gender) returning id`,
        [`${name}${n}`, gender]
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id)
       values ($1, $2, $3)`,
      [id, comp, l]
    );
    kids.push(l);
  }
  return { id, kids };
};
type Out = Record<string, unknown> & {
  participation: Record<string, unknown>;
  report: { heading: string; value: unknown }[];
};
const exportAs = async (who: string) =>
  (await one(t.as<{ e: Out }>(who, `select public.competition_event_exports($1) as e`, [comp]))).e;

describe('the exports (EV-27, migration 0112)', () => {
  it('gives the organiser every file and the report, holding back small counts of people', async () => {
    const bolts = await team('Bolts', 6, 5);
    await team('Nuts', 0, 1);
    for (const l of bolts.kids)
      await t.owner(
        `insert into public.competition_awards (competition_id, learner_id, place, bracket, team_name)
         values ($1, $2, 1, '4-6', 'Bolts')`,
        [comp, l]
      );
    const e = await exportAs(LEAD);
    expect(e['team_list']).toEqual([
      expect.objectContaining({
        team: 'Bolts',
        category: '4-6',
        school: 'Sunrise Primary',
        class: 'Grade 5A',
        members: 11
      }),
      expect.objectContaining({ team: 'Nuts', members: 1, nicknames: 'Nuts0' })
    ]);
    expect(e['winners']).toEqual([
      expect.objectContaining({ category: '4-6', place: 1, place_name: 'Winner', team: 'Bolts' })
    ]);
    expect(String((e['winners'] as { members: string }[])[0]?.members)).toMatch(/^Bolts0, /);
    expect(e['judging_panel']).toHaveLength(2);
    // 12 took part: enough to show, but 6 girls and 6 boys are too few to show by gender.
    expect(e.participation).toMatchObject({
      teams: 2,
      participants: 12,
      female: null,
      male: null,
      judges: 2,
      winners: 1
    });
    expect(e.report).toEqual([
      { heading: 'Teams registered', fill: 'teams', value: 2 },
      { heading: 'Girls taking part', fill: 'female', value: null },
      { heading: 'Judges', fill: 'judges', value: 2 }
    ]);
    const audit = await t.owner<{ after: unknown }>(
      `select after from public.audit_log where action = 'competitions.export'`
    );
    expect(audit).toHaveLength(1);
  });

  it('shows gender once both counts reach the minimum group, and counts only teams that came', async () => {
    await team('Bolts', 10, 10);
    const { id: absent } = await team('Nuts', 4, 4);
    await t.owner(`update public.competition_teams set checked_in = 'here' where name = 'Bolts'`);
    await t.owner(`update public.competition_teams set checked_in = 'absent' where id = $1`, [
      absent
    ]);
    const e = await exportAs(LEAD);
    expect(e.participation).toMatchObject({
      teams: 2,
      teams_arrived: 1,
      participants: 20,
      female: 10,
      male: 10
    });
    expect((e.participation['by_category'] as unknown[])[0]).toEqual({
      category: '4-6',
      participants: 20,
      female: 10,
      male: 10
    });
  });

  it('only the organiser exports', async () => {
    await expect(exportAs(TEACHER)).rejects.toThrow(/only the event's organiser/);
    await expect(exportAs(REF)).rejects.toThrow(/only the event's organiser/);
  });
});
