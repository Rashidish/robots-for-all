// Event builder EV-d part 2 (migrations 0106, 0107; spec EV-17, EV-18, EV-23): mission-sheet
// events run as robot_missions. The referee sends counts, never a total; the database checks them
// against the sheet published with the template and computes the points, the same sums as
// packages/events scoreSheet.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { scoreSheet } from '../../events/src/scoring';
import type { Sheet } from '../../events/src/blocks';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
const REF2 = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;
let team: string;

const template = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../content/events/mission-day/template.json'),
    'utf8'
  )
) as { blocks: { block: string; settings: Record<string, unknown> }[] };
const settings = (id: string) => template.blocks.find((b) => b.block === id)?.settings;
const sheet = (settings('mission_sheet') as { sheets: Sheet[] }).sheets[0] as Sheet;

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

describe('mission score sheets (EV-18, migration 0107)', () => {
  it('runs from the built-in mission-day template, whose scoring matches the file', async () => {
    const c = await one(
      t.owner<{ template_id: string; template_version: number }>(
        `select template_id, template_version from public.competitions where id = $1`,
        [comp]
      )
    );
    expect(c).toEqual({ template_id: 'mission-day', template_version: 1 });
    const { s } = await one(
      t.as<{ s: unknown }>(REF, `select public.competition_scoring($1) as s`, [comp])
    );
    expect(s).toEqual({
      template: 'mission-day',
      sheets: [sheet],
      timer: settings('round_timer'),
      draw: settings('field_draw')
    });
    await expect(t.as(TEACHER, `select public.competition_scoring($1)`, [comp])).rejects.toThrow(
      /don't judge/
    );
  });

  it('computes the same points as the phone, from the counts', async () => {
    const cases: Record<string, number>[] = [
      { block_in_zone: 4, flag_raised: 1, robot_home: 1, robot_touched: 1 },
      { block_in_zone: 2, robot_touched: 5 },
      {},
      { flag_raised: 1 }
    ];
    for (const c of cases) {
      const { p } = await one(
        t.owner<{ p: number }>(`select public.mission_points($1::jsonb, $2::jsonb) as p`, [
          JSON.stringify(sheet),
          JSON.stringify(c)
        ])
      );
      expect(p).toBe(scoreSheet(sheet, c).total);
    }
    for (const bad of [
      { block_in_zone: 5 },
      { ghost: 1 },
      { flag_raised: 0.5 },
      { robot_home: -1 }
    ])
      expect(
        (
          await one(
            t.owner<{ p: number | null }>(
              `select public.mission_points($1::jsonb, $2::jsonb) as p`,
              [JSON.stringify(sheet), JSON.stringify(bad)]
            )
          )
        ).p
      ).toBeNull();
  });

  it('saves counts, refuses impossible ones, and ranks the best round by points', async () => {
    await expect(score(REF, { block_in_zone: 9 })).rejects.toThrow(/score sheet's limits/);
    await score(REF, { block_in_zone: 2, flag_raised: 1 }, 1);
    await score(REF, { block_in_zone: 4, robot_home: 1 }, 2);
    const runs = await t.owner<{ run: number; score: number; flagged: boolean }>(
      `select run, score, flagged from public.judged_runs($1) order by run`,
      [comp]
    );
    expect(runs).toEqual([
      { run: 1, score: 35, flagged: false },
      { run: 2, score: 60, flagged: false }
    ]);
    const board = await t.as<{ name: string; score: number }>(
      LEAD,
      `select name, score from public.competition_leaderboard($1)`,
      [comp]
    );
    expect(board).toEqual([{ name: 'Ants', score: 60 }]);
    // A second referee far apart flags the round for a head judge.
    await score(REF2, { robot_touched: 2 }, 2);
    const flagged = await one(
      t.owner<{ flagged: boolean }>(`select flagged from public.judged_runs($1) where run = 2`, [
        comp
      ])
    );
    expect(flagged.flagged).toBe(true);
  });
});

describe('a sheet per category (EV-18, EV-23; migration 0118)', () => {
  it("scores each team on its own category's sheet, and tells the phone the category", async () => {
    const own = (category: string, points: number) => ({
      category,
      items: [
        { id: `${category === 'all' ? 'any' : 'own'}_piece`, label: 'Piece', points, max: 4 }
      ],
      bonuses: [],
      penalties: [{ id: 'touch', label: 'Touched', points: 5 }],
      floor_zero: false
    });
    await t.owner(
      `insert into public.event_templates (id, version, format, scoring)
       values ('two-sheets', 1, 'robot_missions', $1::jsonb)`,
      [JSON.stringify({ sheets: [own('all', 10), own('4-6', 7)], timer: null, draw: null })]
    );
    // An event keeps its template (a trigger); this test swaps it in directly.
    await t.owner(`alter table public.competitions disable trigger user`);
    await t.owner(`update public.competitions set template_id = 'two-sheets' where id = $1`, [
      comp
    ]);
    await t.owner(`alter table public.competitions enable trigger user`);
    const { teams } = await one(
      t.as<{ teams: { category: string }[] }>(
        REF,
        `select teams from public.judge_competition($1)`,
        [comp]
      )
    );
    expect(teams.map((x) => x.category)).toEqual(['4-6']);
    // The Grade 5 team plays the 4-6 sheet: the sheet for all's lines are refused.
    await expect(score(REF, { any_piece: 1 })).rejects.toThrow(/within the score sheet/);
    await score(REF, { own_piece: 3, touch: 5 });
    const run = await one(
      t.owner<{ score: number }>(`select score from public.judged_runs($1)`, [comp])
    );
    expect(run.score).toBe(21 - 25);
  });
});
