// Medal bands (migration 0406; event builder EV-87, EV-SF-a): the organiser sets bands on the
// final mark (the exhibition's mark as a percentage of the most it can get); each stand gets the
// highest band it reaches once results show; with bands only, the marks go to the organiser alone.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const SAM = '00000000-0000-4000-8000-000000000021';
const TEACHER = '00000000-0000-4000-8000-000000000022';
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
  team: string | null;
  mark: number | null;
  judges: number | null;
  votes: number | null;
  band: string | null;
  my_scores: Record<string, number> | null;
}
interface Exhibition {
  can_edit: boolean;
  can_judge: boolean;
  voting_open: boolean;
  published: boolean;
  bands_on: boolean;
  bands: { kind: string; min: number }[];
  bands_only: boolean;
  criteria: { id: string; name: string; max_points: number }[];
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
const score = (who: string, s: string, scores: Record<string, number>) =>
  t.as(who, `select public.score_stand($1, $2::jsonb)`, [s, JSON.stringify(scores)]);
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [SAM]: 'sam@example.org',
    [TEACHER]: 'teacher@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, SAM, TEACHER, STRANGER])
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
       values ($1, 'Robot Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
});

const setBands = (bands: unknown, only = false, who = LEAD) =>
  t.as(who, `select public.save_medal_bands($1, $2::jsonb, $3)`, [
    comp,
    JSON.stringify(bands),
    only
  ]);
const DEFAULTS = [
  { kind: 'gold', min: 80 },
  { kind: 'silver', min: 70 },
  { kind: 'bronze', min: 60 },
  { kind: 'commended', min: 50 }
];

describe('medal bands (EV-87)', () => {
  it('only the organiser sets them, and the database checks each band', async () => {
    await expect(setBands(DEFAULTS, false, STRANGER)).rejects.toThrow(/organiser/);
    await expect(setBands(DEFAULTS, false, JUDGE)).rejects.toThrow(/organiser/);
    await expect(setBands([{ kind: 'platinum', min: 95 }])).rejects.toThrow(/gold, silver/);
    await expect(
      setBands([
        { kind: 'gold', min: 80 },
        { kind: 'gold', min: 70 }
      ])
    ).rejects.toThrow(/once/);
    await expect(setBands([{ kind: 'gold', min: 0 }])).rejects.toThrow(/1 to 100/);
    await expect(setBands([{ kind: 'gold', min: 80.5 }])).rejects.toThrow(/whole/);
    await expect(
      setBands([
        { kind: 'gold', min: 70 },
        { kind: 'silver', min: 75 }
      ])
    ).rejects.toThrow(/lower/);
    await setBands(DEFAULTS);
    expect((await show(null))?.bands).toEqual(DEFAULTS);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'events.medal_bands'`
    );
    expect(audit).toHaveLength(1);
    // None at all: no bands, and bands only goes with them.
    await setBands([], true);
    const none = await show(null);
    expect(none).toMatchObject({ bands: [], bands_only: false });
  });

  it('gives each stand the highest band its mark reaches, once results show', async () => {
    const car = await stand({ name: 'Solar car' });
    const arm = await stand({ name: 'Robot arm' });
    const kite = await stand({ name: 'Kite' });
    await stand({ name: 'Not judged' });
    const idea = await criterion('The idea', 10);
    const build = await criterion('How well it is built', 10);
    await score(JUDGE, car, { [idea]: 9, [build]: 8 }); // 85%
    await score(JUDGE, arm, { [idea]: 7, [build]: 7 }); // 70%
    await score(JUDGE, kite, { [idea]: 4, [build]: 4 }); // 40%
    await setBands(DEFAULTS);

    const bandsOf = (ex: Exhibition | null) =>
      Object.fromEntries((ex?.stands ?? []).map((s) => [s.name, s.band]));
    // Before publishing, the organiser sees them; nobody else does.
    expect(bandsOf(await show(LEAD))).toEqual({
      'Solar car': 'gold',
      'Robot arm': 'silver',
      Kite: null,
      'Not judged': null
    });
    expect(bandsOf(await show(null))['Solar car']).toBeNull();

    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    const pub = await show(null);
    expect(bandsOf(pub)).toMatchObject({ 'Solar car': 'gold', 'Robot arm': 'silver' });
    expect(pub?.stands.find((s) => s.id === car)?.mark).toBe(17);

    // Bands only: the marks go to the organiser alone.
    await setBands(DEFAULTS, true);
    const only = await show(null);
    expect(only?.bands_only).toBe(true);
    expect(only?.stands.map((s) => s.mark)).toEqual([null, null, null, null]);
    expect(bandsOf(only)['Solar car']).toBe('gold');
    expect((await show(LEAD))?.stands.find((s) => s.id === car)?.mark).toBe(17);
  });

  it('is hidden with its module off', async () => {
    const car = await stand({ name: 'Solar car' });
    const idea = await criterion('The idea', 10);
    await score(JUDGE, car, { [idea]: 9 });
    await setBands(DEFAULTS, true);
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_medal_bands' and kind = 'club'`
    );
    await expect(setBands(DEFAULTS)).rejects.toThrow(/switched off/);
    const off = await show(null);
    expect(off).toMatchObject({ bands_on: false, bands: [], bands_only: false });
    expect(off?.stands[0]).toMatchObject({ band: null, mark: 9 });
  });
});
