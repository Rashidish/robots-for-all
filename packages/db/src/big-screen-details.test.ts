// Event builder EV-BS3 (migration 0317; docs/design/big-screen-ci.md §2, §2a): the big screen's
// hall and day name, each table's last scored run with its score items, the last run across the
// event, and the special awards once results are confirmed. Team names only, as before.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
const REF2 = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;
let team: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
let n = 0;
const score = (judge: string, counts: unknown, run = 1) =>
  t.as(judge, `select public.save_judge_scores($1::jsonb)`, [
    JSON.stringify([
      {
        id: `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`,
        competition: comp,
        team,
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
  const { id: learner } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ('Ant-kid', 'robot', 5)
       returning id`
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    klass,
    learner
  ]);
  ({ id: team } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_competition_team(null, $1, $2, 'Ants', $3::uuid[]) as id`,
      [comp, klass, `{${learner}}`]
    )
  ));
});

interface Run {
  team: string | null;
  run: number;
  arena: number | null;
  points: number | null;
  items: { label: string; count: number; max: number }[] | null;
}
interface Shown {
  venue: string | null;
  day_name: string | null;
  tables_last: Run[];
  last_run: Run | null;
  special_awards: { kind: string; name: string | null; team: string }[];
}
const display = async () =>
  (await one(t.anon<{ d: Shown }>(`select public.competition_display($1) as d`, [comp]))).d;

describe('the big screen details (EV-BS3)', () => {
  it('only the organiser names the hall and the day; blocked words and long names are refused', async () => {
    await t.as(LEAD, `select public.set_event_day($1, true, true, 2, 120)`, [comp]);
    await expect(
      t.as(REF, `select public.set_screen_details($1, 'Hall B', 'Robotics Day')`, [comp])
    ).rejects.toThrow(/only the organiser/);
    await t.as(LEAD, `select public.set_screen_details($1, ' Hall B ', 'Regional Robotics Day')`, [
      comp
    ]);
    expect(await display()).toMatchObject({ venue: 'Hall B', day_name: 'Regional Robotics Day' });
    const { word } = await one(
      t.owner<{ word: string }>(`select word from public.blocked_words limit 1`)
    );
    await expect(
      t.as(LEAD, `select public.set_screen_details($1, $2, null)`, [comp, `Hall ${word}`])
    ).rejects.toThrow(/other words/);
    await expect(
      t.as(LEAD, `select public.set_screen_details($1, $2, null)`, [comp, 'x'.repeat(61)])
    ).rejects.toThrow();
    await t.as(LEAD, `select public.set_screen_details($1, '', '  ')`, [comp]);
    expect(await display()).toMatchObject({ venue: null, day_name: null });
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'competitions.screen_details'`
    );
    expect(audit[0]?.n).toBe(2);
  });

  it("shows each table's last scored run with its items, and the last run across the event", async () => {
    await t.as(LEAD, `select public.set_event_day($1, true, true, 2, 120)`, [comp]);
    await t.owner(
      `insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind, team_id, run)
       values ($1, 1, 1, now() - interval '5 minutes', 'run', $2, 1),
              ($1, 2, 1, now() - interval '2 minutes', 'run', $2, 2)`,
      [comp, team]
    );
    await t.owner(`update public.competition_teams set inspection = 'passed' where id = $1`, [
      team
    ]);
    expect(await display()).toMatchObject({ tables_last: [], last_run: null });
    await score(REF, { block_in_zone: 2, flag_raised: 1, robot_home: 0, robot_touched: 1 }, 1);
    // A second referee's score for the same run: the latest counts once.
    await score(REF2, { block_in_zone: 3, flag_raised: 1, robot_home: 0, robot_touched: 0 }, 1);
    let d = await display();
    expect(d.tables_last).toHaveLength(1);
    expect(d.tables_last[0]).toMatchObject({ team: 'Ants', run: 1, arena: 1, points: 45 });
    expect(d.tables_last[0]?.items).toEqual([
      { label: 'Block pushed into its zone', count: 3, max: 4 },
      { label: 'Flag raised', count: 1, max: 1 },
      { label: 'Robot back home at the end', count: 0, max: 1 }
    ]);
    await score(REF, { block_in_zone: 4, flag_raised: 1, robot_home: 1, robot_touched: 0 }, 2);
    d = await display();
    expect(d.tables_last.map((r) => [r.arena, r.run])).toEqual([
      [1, 1],
      [2, 2]
    ]);
    expect(d.last_run).toMatchObject({ team: 'Ants', run: 2, arena: 2, points: 75 });
    // A name waiting for a moderator is never shown.
    await t.owner(`update public.competition_teams set needs_check = true where id = $1`, [team]);
    d = await display();
    expect(d.tables_last).toEqual([]);
    expect(d.last_run).toBeNull();
  });

  it('shows the special awards only once results are confirmed', async () => {
    await t.as(LEAD, `select public.set_event_day($1, true, true, 2, 120)`, [comp]);
    await t.owner(
      `insert into public.competition_special_awards (competition_id, kind, criteria, team_id)
       values ($1, 'teamwork', array['teamwork'], $2), ($1, 'design', array['design'], null)`,
      [comp, team]
    );
    await t.owner(
      `insert into public.competition_special_awards (competition_id, kind, name, criteria, team_id)
       values ($1, 'own', 'Best rhino', array['design'], $2)`,
      [comp, team]
    );
    expect((await display()).special_awards).toEqual([]);
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);
    expect((await display()).special_awards).toEqual([
      { kind: 'own', name: 'Best rhino', team: 'Ants' },
      { kind: 'teamwork', name: null, team: 'Ants' }
    ]);
  });
});
