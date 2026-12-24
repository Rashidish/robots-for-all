// Levels that feed the next one, first part (migration 0426; event builder EV-90, EV-SF-d1): the
// organiser marks the event's round and how projects go through (medal bands or the top places),
// puts a project through or takes it off by hand, and who goes through shows with the results.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Exhibition {
  round_on: boolean;
  round_level: string | null;
  go_through: Record<string, unknown> | null;
  stands: { id: string; name: string; goes: boolean | null; goes_set: boolean | null }[];
}
const show = async (who: string | null) => {
  const sql = `select public.exhibition($1) as v`;
  const rows = who
    ? await t.as<{ v: Exhibition | null }>(who, sql, [comp])
    : await t.anon<{ v: Exhibition | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const goes = async (who: string | null = LEAD) =>
  Object.fromEntries((await show(who))?.stands.map((s) => [s.name, s.goes]) ?? []);
const round = (level: string | null, rule: unknown, who = LEAD) =>
  t.as(who, `select public.save_event_round($1, $2, $3::jsonb)`, [
    comp,
    level,
    rule === null ? null : JSON.stringify(rule)
  ]);
const byHand = (stand: string, on: boolean | null, who = LEAD) =>
  t.as(who, `select public.set_stand_goes_through($1, $2)`, [stand, on]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  );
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

/** Four projects with one criterion out of 10, judged 9, 9, 7 and 4; one more not judged. */
async function projects() {
  await t.as(LEAD, `select public.save_stand_criterion($1, null, 'Overall', 10)`, [comp]);
  const ex = await one(
    t.as<{ v: { criteria: { id: string }[] } }>(LEAD, `select public.exhibition($1) as v`, [comp])
  );
  const crit = ex.v.criteria[0]?.id ?? '';
  const ids: Record<string, string> = {};
  for (const [name, points] of [
    ['Solar car', 9],
    ['Wind pump', 9],
    ['Water filter', 7],
    ['Bird feeder', 4],
    ['Late one', null]
  ] as const) {
    const { id } = await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify({ name })
      ])
    );
    ids[name] = id;
    if (points !== null)
      await t.as(JUDGE, `select public.score_stand($1, $2::jsonb)`, [
        id,
        JSON.stringify({ [crit]: points })
      ]);
  }
  return ids;
}

describe('levels that feed the next one (EV-90, EV-SF-d1)', () => {
  it('only the organiser sets the round, checked by the database', async () => {
    await expect(round('district', { by: 'top', n: 3 }, JUDGE)).rejects.toThrow(/organiser/);
    await expect(round('county', null)).rejects.toThrow(/school, district/);
    await expect(round('school', { by: 'luck' })).rejects.toThrow(/by band or by the top/);
    await expect(round('school', { by: 'top', n: 0 })).rejects.toThrow(/1 to 100/);
    await expect(round('school', { by: 'top', n: 2.5 })).rejects.toThrow(/1 to 100/);
    await expect(round('school', { by: 'band', bands: [] })).rejects.toThrow(/choose the bands/);
    await expect(round('school', { by: 'band', bands: ['gold', 'gold'] })).rejects.toThrow(
      /choose the bands/
    );
    await expect(round('school', { by: 'band', bands: ['platinum'] })).rejects.toThrow(
      /choose the bands/
    );
    await round('school', { by: 'band', bands: ['silver', 'gold'] });
    const ex = await show(null);
    expect(ex?.round_on).toBe(true);
    expect(ex?.round_level).toBe('school');
    expect(ex?.go_through).toEqual({ by: 'band', bands: ['gold', 'silver'] });
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'events.round'`
    );
    expect(audit?.n).toBe(1);
  });

  it('the top places go through, ties together; by hand over the rule', async () => {
    const ids = await projects();
    await round('school', { by: 'top', n: 1 });
    // Equal marks both go.
    expect(await goes()).toEqual({
      'Solar car': true,
      'Wind pump': true,
      'Water filter': false,
      'Bird feeder': false,
      'Late one': false
    });
    await round('school', { by: 'top', n: 3 });
    expect((await goes())['Water filter']).toBe(true);
    // A team that can't travel comes off; another goes on.
    await byHand(ids['Wind pump'] ?? '', false);
    await byHand(ids['Bird feeder'] ?? '', true);
    await expect(byHand(ids['Solar car'] ?? '', false, JUDGE)).rejects.toThrow(/organiser/);
    const lead = await show(LEAD);
    expect(lead?.stands.find((s) => s.name === 'Wind pump')).toMatchObject({
      goes: false,
      goes_set: true
    });
    expect((await goes())['Bird feeder']).toBe(true);
    await byHand(ids['Wind pump'] ?? '', null);
    expect((await goes())['Wind pump']).toBe(true);
  });

  it('by medal band, shown to others once results are published', async () => {
    await projects();
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      comp,
      JSON.stringify([
        { kind: 'gold', min: 80 },
        { kind: 'silver', min: 70 }
      ])
    ]);
    await round('district', { by: 'band', bands: ['gold'] });
    expect(await goes()).toMatchObject({
      'Solar car': true,
      'Wind pump': true,
      'Water filter': false
    });
    expect(Object.values(await goes(STRANGER)).every((g) => g === null)).toBe(true);
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    expect((await goes(STRANGER))['Solar car']).toBe(true);
    expect((await show(STRANGER))?.stands[0]?.goes_set).toBeNull();
  });

  it('is off with its module off', async () => {
    await round('school', { by: 'top', n: 3 });
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_rounds' and kind = 'club'`
    );
    await expect(round('school', { by: 'top', n: 3 })).rejects.toThrow(/switched off/);
    const off = await show(LEAD);
    expect(off?.round_on).toBe(false);
    expect(off?.round_level).toBeNull();
  });
});
