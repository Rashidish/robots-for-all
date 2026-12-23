// The project judging rubric (migration 0412; event builder EV-88, EV-SF-b1): weighted criteria
// from the template or the organiser's own, several judges per project, the final mark as the
// judges' weighted average or the head judge's moderated mark, and the head judge's lock.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const SAM = '00000000-0000-4000-8000-000000000021';
const TEACHER = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const HEAD = '00000000-0000-4000-8000-000000000013';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Stand {
  final: number | null;
  computed: number | null;
  moderated: number | null;
  id: string;
  name: string;
  team: string | null;
  mark: number | null;
  judges: number | null;
  votes: number | null;
  band: string | null;
  my_scores: Record<string, number> | null;
}
interface Exhibition {
  can_moderate: boolean;
  rubric_on: boolean;
  rubric_mode: string;
  locked: boolean;
  can_edit: boolean;
  can_judge: boolean;
  voting_open: boolean;
  published: boolean;
  bands_on: boolean;
  bands: { kind: string; min: number }[];
  bands_only: boolean;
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
const stand = async (p: Record<string, unknown>, who = LEAD) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const score = (who: string, s: string, scores: Record<string, number>) =>
  t.as(who, `select public.score_stand($1, $2::jsonb)`, [s, JSON.stringify(scores)]);
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [SAM]: 'sam@example.org',
    [TEACHER]: 'teacher@example.org',
    [STRANGER]: 'stranger@example.org',
    [HEAD]: 'head@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, SAM, TEACHER, STRANGER, HEAD])
    await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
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
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
});

const RUBRIC = [
  { name: 'Introduction', max_points: 10, weight: 10 },
  { name: 'Method', max_points: 10, weight: 20 },
  { name: 'Results and discussion', max_points: 10, weight: 25 },
  { name: 'Limitations and conclusion', max_points: 10, weight: 15 },
  { name: 'Originality and creativity', max_points: 10, weight: 15 },
  { name: 'Communication and interview', max_points: 10, weight: 15 }
];
const saveRubric = (criteria: unknown, who = LEAD) =>
  t.as(who, `select public.save_project_rubric($1, $2::jsonb)`, [comp, JSON.stringify(criteria)]);
const setMode = (mode: string, who = LEAD) =>
  t.as(who, `select public.set_rubric_mode($1, $2)`, [comp, mode]);
const moderate = (s: string, percent: number | null, who = HEAD) =>
  t.as(who, `select public.moderate_stand($1, $2)`, [s, percent]);
const lock = (on: boolean, who = HEAD) =>
  t.as(who, `select public.lock_stand_results($1, $2)`, [comp, on]);
describe('the project judging rubric (EV-88)', () => {
  beforeEach(async () => {
    await t.owner(
      `insert into public.competition_judges (competition_id, user_id, head) values ($1, $2, true)`,
      [comp, HEAD]
    );
  });

  it('only the organiser sets the rubric, checked by the database, and never after scoring', async () => {
    await expect(saveRubric(RUBRIC, JUDGE)).rejects.toThrow(/organiser/);
    await expect(saveRubric(RUBRIC, HEAD)).rejects.toThrow(/organiser/);
    await expect(saveRubric([])).rejects.toThrow(/one to eight/);
    await expect(saveRubric([{ name: 'Method', max_points: 25, weight: 10 }])).rejects.toThrow(
      /1 to 20 points/
    );
    await expect(saveRubric([{ name: 'Method', max_points: 10, weight: 0 }])).rejects.toThrow(
      /weighted 1 to 100/
    );
    await expect(
      saveRubric([
        { name: 'Method', max_points: 10, weight: 10 },
        { name: 'method', max_points: 10, weight: 10 }
      ])
    ).rejects.toThrow(/once/);
    await saveRubric(RUBRIC);
    const ex = await show(LEAD);
    expect(ex?.criteria.map((c) => [c.name, c.weight])).toEqual(
      RUBRIC.map((c) => [c.name, c.weight])
    );
    const car = await stand({ name: 'Solar car' });
    await score(JUDGE, car, { [ex?.criteria[0]?.id ?? '']: 5 });
    await expect(saveRubric(RUBRIC)).rejects.toThrow(/scored already/);
    // The weights can still change.
    await t.as(LEAD, `select public.save_criterion_weight($1, $2, 30)`, [
      comp,
      ex?.criteria[0]?.id
    ]);
    await expect(
      t.as(LEAD, `select public.save_criterion_weight($1, $2, 101)`, [comp, ex?.criteria[0]?.id])
    ).rejects.toThrow(/1 to 100/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.%' order by action`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.criterion_weight',
      'events.project_rubric'
    ]);
  });

  it("works out the final mark from several judges' weighted averages", async () => {
    await saveRubric([
      { name: 'Method', max_points: 10, weight: 75 },
      { name: 'Poster', max_points: 20, weight: 25 }
    ]);
    const ex = await show(LEAD);
    const [method, poster] = (ex?.criteria ?? []).map((c) => c.id);
    const car = await stand({ name: 'Solar car' });
    await stand({ name: 'Not judged' });
    // Method: (8 + 6) / 2 = 7 of 10 → 70% × 75; poster: (20 + 10) / 2 = 15 of 20 → 75% × 25.
    await score(JUDGE, car, { [method ?? '']: 8, [poster ?? '']: 20 });
    await score(HEAD, car, { [method ?? '']: 6, [poster ?? '']: 10 });
    const s = (await show(LEAD))?.stands.find((x) => x.id === car);
    expect(Number(s?.final)).toBeCloseTo(71.25, 2);
    expect(s?.mark).toBe(22);
    expect((await show(LEAD))?.stands.find((x) => x.name === 'Not judged')?.final).toBeNull();

    // Medal bands read the final mark: 71.25% is silver.
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      comp,
      JSON.stringify([
        { kind: 'gold', min: 80 },
        { kind: 'silver', min: 70 }
      ])
    ]);
    expect((await show(LEAD))?.stands.find((x) => x.id === car)?.band).toBe('silver');

    // A criterion without a weight: the plain mark as a percentage (22 of 30).
    await t.as(LEAD, `select public.save_criterion_weight($1, $2, null)`, [comp, poster]);
    expect(Number((await show(LEAD))?.stands.find((x) => x.id === car)?.final)).toBeCloseTo(
      73.33,
      2
    );
    // Nobody else sees the final mark before results are published.
    expect((await show(null))?.stands.find((x) => x.id === car)?.final ?? null).toBeNull();
    expect((await show(JUDGE))?.stands.find((x) => x.id === car)?.final ?? null).toBeNull();
  });

  it('lets the head judge moderate and lock, and the lock stops scoring', async () => {
    await saveRubric(RUBRIC);
    const ex = await show(LEAD);
    const first = ex?.criteria[0]?.id ?? '';
    const car = await stand({ name: 'Solar car' });
    await score(JUDGE, car, { [first]: 5 });
    expect((await show(HEAD))?.can_moderate).toBe(true);
    expect((await show(JUDGE))?.can_moderate).toBe(false);
    // Moderated marks only when the organiser chooses them.
    await expect(moderate(car, 64)).rejects.toThrow(/average/);
    await expect(setMode('moderated', HEAD)).rejects.toThrow(/organiser/);
    await setMode('moderated');
    await expect(moderate(car, 64, JUDGE)).rejects.toThrow(/head judge/);
    await expect(moderate(car, 101)).rejects.toThrow(/0 to 100/);
    await moderate(car, 64);
    const head = (await show(HEAD))?.stands.find((x) => x.id === car);
    expect(Number(head?.final)).toBe(64);
    expect(Number(head?.moderated)).toBe(64);
    expect(Number(head?.computed)).toBeCloseTo(5, 2);
    // Published: everyone sees the final mark, never the computed or moderated ones.
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    const pub = (await show(null))?.stands.find((x) => x.id === car);
    expect(Number(pub?.final)).toBe(64);
    expect(pub?.computed ?? null).toBeNull();
    await t.as(LEAD, `select public.publish_stand_results($1, false)`, [comp]);

    await expect(lock(true, JUDGE)).rejects.toThrow(/head judge/);
    await lock(true);
    expect((await show(null))?.locked).toBe(true);
    await expect(score(JUDGE, car, { [first]: 9 })).rejects.toThrow(/locked/);
    await expect(moderate(car, 70)).rejects.toThrow(/locked/);
    await expect(setMode('average')).rejects.toThrow(/locked/);
    await lock(false);
    await score(JUDGE, car, { [first]: 9 });
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'events.lock_stand_results'`
    );
    expect(audit).toHaveLength(2);
  });

  it('is hidden with its module off: plain marks, no weights, no moderation', async () => {
    await saveRubric([
      { name: 'Method', max_points: 10, weight: 75 },
      { name: 'Poster', max_points: 10, weight: 25 }
    ]);
    const ex = await show(LEAD);
    const [method, poster] = (ex?.criteria ?? []).map((c) => c.id);
    const car = await stand({ name: 'Solar car' });
    await score(JUDGE, car, { [method ?? '']: 10, [poster ?? '']: 0 });
    await setMode('moderated');
    await moderate(car, 20);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_project_rubric' and kind = 'club'`
    );
    const off = await show(LEAD);
    expect(off).toMatchObject({ rubric_on: false, rubric_mode: 'average', can_moderate: false });
    expect(off?.criteria.map((c) => c.weight)).toEqual([null, null]);
    expect(Number(off?.stands[0]?.final)).toBe(50);
    await expect(saveRubric(RUBRIC)).rejects.toThrow(/switched off/);
    await expect(moderate(car, 30)).rejects.toThrow(/switched off/);
  });
});
