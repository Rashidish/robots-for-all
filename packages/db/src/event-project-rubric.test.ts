// The project judging rubric (migration 0411; event builder EV-88, EV-SF-b1): weighted criteria,
// the reviewed template, several judges' average, the chief judge's moderated mark and lock, and
// medal bands on the final mark.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const JUDGE2 = '00000000-0000-4000-8000-000000000013';
const CHIEF = '00000000-0000-4000-8000-000000000014';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Stand {
  id: string;
  name: string;
  mark: number | null;
  percent: number | null;
  average: number | null;
  moderated: number | null;
  judges: number | null;
  band: string | null;
}
interface Exhibition {
  rubric_on: boolean;
  locked: boolean;
  can_moderate: boolean;
  criteria: { id: string; name: string; max_points: number; weight: number | null }[];
  stands: Stand[];
}
const show = async (who: string | null) => {
  const sql = `select public.exhibition($1) as v`;
  const rows = who
    ? await t.as<{ v: Exhibition | null }>(who, sql, [comp])
    : await t.anon<{ v: Exhibition | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const stand = async (name: string) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify({ name })
      ])
    )
  ).id;
const criterion = async (name: string, max: number) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_stand_criterion($1, null, $2, $3) as id`, [
        comp,
        name,
        max
      ])
    )
  ).id;
const weight = (id: string, w: number | null, who = LEAD) =>
  t.as(who, `select public.set_criterion_weight($1, $2, $3)`, [comp, id, w]);
const score = (who: string, s: string, scores: Record<string, number>) =>
  t.as(who, `select public.score_stand($1, $2::jsonb)`, [s, JSON.stringify(scores)]);
const moderate = (who: string, s: string, p: number | null) =>
  t.as(who, `select public.moderate_stand($1, $2)`, [s, p]);
const lock = (who: string, on: boolean) =>
  t.as(who, `select public.lock_rubric_results($1, $2)`, [comp, on]);
const apply = (criteria: unknown, who = LEAD) =>
  t.as(who, `select public.apply_project_rubric($1, $2::jsonb)`, [comp, JSON.stringify(criteria)]);
const of = (ex: Exhibition | null, name: string) => ex?.stands.find((s) => s.name === name);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [JUDGE2]: 'judge2@example.org',
    [CHIEF]: 'chief@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, JUDGE2, CHIEF, STRANGER])
    await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Hill Club', 'Gauteng', now(), 'official_email') returning id`
    )
  ));
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Science Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(
    `insert into public.competition_judges (competition_id, user_id, head)
     values ($1, $2, false), ($1, $3, false), ($1, $4, true)`,
    [comp, JUDGE, JUDGE2, CHIEF]
  );
});

const TEMPLATE = [
  { name: 'Introduction', max_points: 10, weight: 10 },
  { name: 'Method', max_points: 10, weight: 20 },
  { name: 'Results and discussion', max_points: 10, weight: 20 },
  { name: 'Limitations and conclusion', max_points: 10, weight: 15 },
  { name: 'Originality and creativity', max_points: 10, weight: 15 },
  { name: 'Communication and the interview', max_points: 10, weight: 20 }
];

describe('project judging rubric (EV-88)', () => {
  it('puts the template in place before any scores, organiser only', async () => {
    await criterion('Old one', 5);
    await expect(apply(TEMPLATE, STRANGER)).rejects.toThrow(/organiser/);
    await expect(apply([])).rejects.toThrow(/one to eight/);
    await expect(apply([{ name: 'X', max_points: 10 }])).rejects.toThrow(/2 to 60/);
    await expect(apply([{ name: 'Method', max_points: 30 }])).rejects.toThrow(/1 to 20/);
    await expect(apply([{ name: 'Method', max_points: 10, weight: 0 }])).rejects.toThrow(
      /1 to 100/
    );
    await apply(TEMPLATE);
    const ex = await show(LEAD);
    expect(ex?.criteria.map((c) => [c.name, c.weight])).toEqual(
      TEMPLATE.map((c) => [c.name, c.weight])
    );
    // Once judges have scored, the template no longer replaces the criteria.
    const s = await stand('Water filter');
    await score(JUDGE, s, { [ex?.criteria[0]?.id ?? '']: 5 });
    await expect(apply(TEMPLATE)).rejects.toThrow(/scored already/);
    const audit = await t.owner(
      `select 1 from public.audit_log where action = 'events.project_rubric'`
    );
    expect(audit).toHaveLength(1);
  });

  it('weighs the judges’ average and keeps unweighted marks as they were', async () => {
    const filter = await stand('Water filter');
    const idea = await criterion('The idea', 10);
    const method = await criterion('Method', 20);
    await score(JUDGE, filter, { [idea]: 10, [method]: 4 });
    await score(JUDGE2, filter, { [idea]: 6, [method]: 8 });
    // No weights: each criterion's weight is its points, as the stand mark: (8 + 6) / 30.
    let ex = await show(LEAD);
    expect(of(ex, 'Water filter')).toMatchObject({ mark: 14, judges: 2, average: 46.7 });
    expect(of(ex, 'Water filter')?.percent).toBe(46.7);
    // Weights 3 and 1: (0.8 × 3 + 0.3 × 1) / 4 = 67.5%.
    await expect(weight(idea, 3, STRANGER)).rejects.toThrow(/organiser/);
    await expect(weight(idea, 101)).rejects.toThrow(/1 to 100/);
    await weight(idea, 3);
    await weight(method, 1);
    ex = await show(LEAD);
    expect(of(ex, 'Water filter')?.percent).toBe(67.5);
    expect(ex?.criteria.map((c) => c.weight)).toEqual([3, 1]);
    // Before publishing, nobody else sees the marks; the chief judge does.
    expect(of(await show(null), 'Water filter')?.percent).toBeNull();
    expect(of(await show(JUDGE), 'Water filter')?.percent).toBeNull();
    expect(of(await show(CHIEF), 'Water filter')?.average).toBe(67.5);
  });

  it('lets the chief judge moderate and lock, and bands read the final mark', async () => {
    const filter = await stand('Water filter');
    const kite = await stand('Kite');
    const idea = await criterion('The idea', 10);
    await score(JUDGE, filter, { [idea]: 7 }); // 70%
    await score(JUDGE, kite, { [idea]: 5 }); // 50%
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      comp,
      JSON.stringify([
        { kind: 'gold', min: 80 },
        { kind: 'silver', min: 70 }
      ])
    ]);
    expect(of(await show(LEAD), 'Water filter')?.band).toBe('silver');

    await expect(moderate(JUDGE, filter, 85)).rejects.toThrow(/chief judge/);
    await expect(moderate(CHIEF, filter, 101)).rejects.toThrow(/0 to 100/);
    await expect(moderate(CHIEF, filter, 80.25)).rejects.toThrow(/one decimal/);
    await moderate(CHIEF, filter, 85);
    let ex = await show(CHIEF);
    expect(ex?.can_moderate).toBe(true);
    expect(of(ex, 'Water filter')).toMatchObject({
      average: 70,
      moderated: 85,
      percent: 85,
      band: 'gold'
    });
    // A moderated mark cleared goes back to the average.
    await moderate(CHIEF, kite, 60);
    await moderate(CHIEF, kite, null);
    expect(of(await show(LEAD), 'Kite')).toMatchObject({ moderated: null, percent: 50 });

    // Locked: no scores, criteria or moderated marks change.
    await expect(lock(JUDGE, true)).rejects.toThrow(/chief judge/);
    await lock(CHIEF, true);
    expect((await show(LEAD))?.locked).toBe(true);
    await expect(score(JUDGE, kite, { [idea]: 9 })).rejects.toThrow(/locked/);
    await expect(moderate(CHIEF, kite, 90)).rejects.toThrow(/locked/);
    await expect(criterion('Late one', 5)).rejects.toThrow(/locked/);
    await expect(weight(idea, 5)).rejects.toThrow(/locked/);
    // Deleting a stand still works (a cascade is never refused).
    await t.as(LEAD, `select public.delete_event_stand($1, $2)`, [comp, kite]);
    await lock(CHIEF, false);
    await score(JUDGE, filter, { [idea]: 8 });
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log
        where action in ('events.moderate_stand', 'events.rubric_lock') order by id`
    );
    expect(audit.length).toBe(5);

    // Published: everyone sees the final mark and band.
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    ex = await show(null);
    expect(of(ex, 'Water filter')).toMatchObject({ percent: 85, band: 'gold', average: null });
    await expect(moderate(CHIEF, filter, 90)).rejects.toThrow(/published/);
  });

  it('is plain stand judging with its module off', async () => {
    const filter = await stand('Water filter');
    const idea = await criterion('The idea', 10);
    const build = await criterion('Build', 10);
    await weight(idea, 9);
    await score(JUDGE, filter, { [idea]: 10, [build]: 0 });
    await moderate(CHIEF, filter, 99);
    await lock(CHIEF, true);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_project_rubric' and kind = 'club'`
    );
    const ex = await show(LEAD);
    expect(ex).toMatchObject({ rubric_on: false, locked: false, can_moderate: false });
    expect(ex?.criteria.map((c) => c.weight)).toEqual([null, null]);
    expect(of(ex, 'Water filter')).toMatchObject({ percent: 50, moderated: null });
    // The lock no longer holds, and the chief judge's tools are refused.
    await score(JUDGE, filter, { [build]: 2 });
    await expect(moderate(CHIEF, filter, 80)).rejects.toThrow(/switched off/);
    await expect(apply(TEMPLATE)).rejects.toThrow(/switched off/);
  });
});
