// The medal bands block (migration 0404; event builder EV-87, EV-SF-a): bands on each judged
// stand's mark as a percentage of the rubric's points, the defaults or the organiser's own, shown
// with the ranking or bands only (then no marks for anyone but the organiser).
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
  percent?: number | null;
  band?: number | null;
  team: string | null;
  mark: number | null;
  judges: number | null;
  votes: number | null;
  my_scores: Record<string, number> | null;
}
interface Exhibition {
  medals?: {
    bands: { kind: string; name: string | null; min: number }[];
    bands_only: boolean;
    custom: boolean;
  } | null;
  can_edit: boolean;
  can_judge: boolean;
  voting_open: boolean;
  published: boolean;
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

const setBands = (who: string, bands: unknown, only = false) =>
  t.as(who, `select public.set_medal_bands($1, $2::jsonb, $3)`, [
    comp,
    bands === null ? null : JSON.stringify(bands),
    only
  ]);

describe('medal bands (EV-87)', () => {
  it('bands each judged stand by its percentage, with the ranking or bands only', async () => {
    const car = await stand({ name: 'Solar car' });
    const arm = await stand({ name: 'Robot arm' });
    const pump = await stand({ name: 'Water pump' });
    const kite = await stand({ name: 'Kite' });
    const idea = await criterion('The idea', 10);
    const build = await criterion('How well it is built', 10);
    await score(JUDGE, car, { [idea]: 9, [build]: 8 }); // 85%
    await score(JUDGE, arm, { [idea]: 7, [build]: 7 }); // 70%
    await score(JUDGE, pump, { [idea]: 5, [build]: 4 }); // 45%: no band
    // Kite is never judged.

    const lead = await show(LEAD);
    expect(lead?.medals).toEqual({
      bands: [
        { kind: 'gold', name: null, min: 80 },
        { kind: 'silver', name: null, min: 70 },
        { kind: 'bronze', name: null, min: 60 },
        { kind: 'commended', name: null, min: 50 }
      ],
      bands_only: false,
      custom: false
    });
    const of = (e: Exhibition | null, id: string) => e?.stands.find((s) => s.id === id);
    expect(of(lead, car)).toMatchObject({ mark: 17, percent: 85, band: 0 });
    expect(of(lead, arm)).toMatchObject({ percent: 70, band: 1 });
    expect(of(lead, pump)).toMatchObject({ percent: 45, band: null });
    expect(of(lead, kite)).toMatchObject({ percent: null, band: null });
    // Not published: no one else sees marks or bands.
    expect(of(await show(null), car)).toMatchObject({ mark: null, band: null });

    // The organiser's own bands, checked.
    await expect(setBands(STRANGER, null)).rejects.toThrow(/organiser/);
    await expect(setBands(LEAD, [])).rejects.toThrow(/one to six/);
    await expect(
      setBands(LEAD, [
        { kind: 'gold', min: 60 },
        { kind: 'silver', min: 70 }
      ])
    ).rejects.toThrow(/highest mark down/);
    await expect(
      setBands(LEAD, [
        { kind: 'gold', min: 80 },
        { kind: 'gold', min: 70 }
      ])
    ).rejects.toThrow(/each band once/);
    await expect(setBands(LEAD, [{ kind: 'own', name: 'A', min: 50 }])).rejects.toThrow(/2 to 30/);
    await expect(setBands(LEAD, [{ kind: 'gold', min: 80.5 }])).rejects.toThrow(/0 to 100/);
    await expect(setBands(LEAD, [{ kind: 'gold' }])).rejects.toThrow(/0 to 100/);
    await expect(setBands(LEAD, [{ kind: 'platinum', min: 90 }])).rejects.toThrow(/gold, silver/);

    await setBands(
      LEAD,
      [
        { kind: 'gold', min: 85 },
        { kind: 'own', name: 'Merit', min: 40 }
      ],
      true
    );
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    const pub = await show(null);
    expect(pub?.medals).toMatchObject({ bands_only: true, custom: true });
    expect(pub?.medals?.bands[1]).toEqual({ kind: 'own', name: 'Merit', min: 40 });
    // Bands only: everyone else gets the band, never the mark or percentage.
    expect(of(pub, car)).toMatchObject({ mark: null, percent: null, band: 0 });
    expect(of(pub, arm)).toMatchObject({ mark: null, band: 1 });
    expect(of(pub, pump)).toMatchObject({ band: 1 });
    // The organiser still sees the marks.
    expect(of(await show(LEAD), arm)).toMatchObject({ mark: 14, percent: 70, band: 1 });

    // Back to the defaults, with the ranking.
    await setBands(LEAD, null, false);
    const back = await show(null);
    expect(back?.medals).toMatchObject({ bands_only: false, custom: false });
    expect(of(back, arm)).toMatchObject({ mark: 14, percent: 70, band: 1 });
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'events.medal_bands'`
    );
    expect(audit).toHaveLength(2);
  });

  it('is left out with its module off', async () => {
    const car = await stand({ name: 'Solar car' });
    const idea = await criterion('The idea', 10);
    await score(JUDGE, car, { [idea]: 9 });
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_medal_bands' and kind = 'club'`
    );
    const lead = await show(LEAD);
    expect(lead?.medals).toBeNull();
    expect(lead?.stands[0]).toMatchObject({ mark: 9, band: null, percent: null });
    await expect(setBands(LEAD, null)).rejects.toThrow(/switched off/);
  });
});
