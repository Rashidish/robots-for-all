// Rounds of a series (migration 0432; event builder EV-90, EV-SF-d1): an event is a school,
// district, regional, provincial or national round; the next round's organiser shares a code, the
// earlier round's organiser enters it; each round chooses who goes through (from a band up, or the
// top N in each category); the next round sees only how many each earlier round sends.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const DISTRICT = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let school: string;
let district: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Round {
  on: boolean;
  round: string | null;
  code: string | null;
  feeds: { name: string; round: string } | null;
  rule: { by: string; band?: string; top?: number } | null;
  projects: {
    name: string;
    category: string;
    final: number | null;
    band: string | null;
    goes: boolean;
  }[];
  fed_by: { name: string; round: string; going: number }[];
}
const round = async (who: string, comp: string) =>
  (await one(t.as<{ v: Round | null }>(who, `select public.series_round($1) as v`, [comp]))).v;
const setRound = (comp: string, r: string | null, who = LEAD) =>
  t.as(who, `select public.save_series_round($1, $2)`, [comp, r]);
const openCode = async (comp: string, who: string) =>
  (await one(t.as<{ v: string }>(who, `select public.set_round_code($1, true) as v`, [comp]))).v;
const feed = (comp: string, code: string | null, who = LEAD) =>
  t.as<{ v: unknown }>(who, `select public.feed_next_round($1, $2) as v`, [comp, code]);
const rule = (comp: string, r: unknown, who = LEAD) =>
  t.as(who, `select public.save_advance_rule($1, $2::jsonb)`, [comp, JSON.stringify(r)]);

const event = async (orgId: string, name: string, code: string) =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility)
         values ($1, $2, 'robot_timed', array['4-6'], now() - interval '1 day',
           now() + interval '9 days', $3, 'open', 'public')
         returning id`,
        [orgId, name, code]
      )
    )
  ).id;
const organisation = async (name: string, admin: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', $1, 'Gauteng', now(), 'official_email') returning id`,
      [name]
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [id, admin]
  );
  return id;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [DISTRICT]: 'district@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, DISTRICT, STRANGER]) await t.as(u, `select public.touch_adult()`);
  school = await event(await organisation('Hill School', LEAD), 'Hill School Expo', 'BCDFGHJK');
  district = await event(
    await organisation('District Office', DISTRICT),
    'District Expo',
    'KJHGFDCB'
  );
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    school,
    JUDGE
  ]);
});

describe('rounds of a series (EV-90)', () => {
  it('only the organiser sets the round, and the database checks it', async () => {
    await expect(setRound(school, 'school', STRANGER)).rejects.toThrow(/organiser/);
    await expect(setRound(school, 'school', JUDGE)).rejects.toThrow(/organiser/);
    await expect(setRound(school, 'county')).rejects.toThrow(/school, district/);
    await setRound(school, 'school');
    expect(await round(LEAD, school)).toMatchObject({ on: true, round: 'school', feeds: null });
    expect(await round(STRANGER, school)).toBeNull();
    expect(await round(DISTRICT, school)).toBeNull();
    const audit = await t.owner(
      `select 1 from public.audit_log where action = 'events.series_round'`
    );
    expect(audit).toHaveLength(1);
  });

  it('links an earlier round to a higher one by its code, never the other way', async () => {
    await setRound(school, 'school');
    await expect(
      t.as(DISTRICT, `select public.set_round_code($1, true)`, [district])
    ).rejects.toThrow(/round first/);
    await setRound(district, 'district', DISTRICT);
    const code = await openCode(district, DISTRICT);
    expect(code).toMatch(/^[A-Z0-9]{10}$/);
    await expect(feed(school, 'NOPE123456')).rejects.toThrow(/no round/);
    // Typed with spaces or small letters, it still matches.
    const [linked] = await feed(school, ` ${code.slice(0, 5).toLowerCase()} ${code.slice(5)} `);
    expect(linked?.v).toEqual({ name: 'District Expo', round: 'district' });
    expect((await round(LEAD, school))?.feeds).toEqual({
      name: 'District Expo',
      round: 'district'
    });

    // The district can't feed the school round, nor become a lower level while fed.
    await t.as(LEAD, `select public.set_round_code($1, true)`, [school]);
    const schoolCode = (await round(LEAD, school))?.code ?? '';
    await expect(feed(district, schoolCode, DISTRICT)).rejects.toThrow(/higher level/);
    await expect(setRound(district, 'school', DISTRICT)).rejects.toThrow(/lower level/);
    await expect(setRound(school, 'regional')).rejects.toThrow(/higher level/);

    // Closing the code stops new links; the link made stays until removed.
    await t.as(DISTRICT, `select public.set_round_code($1, false)`, [district]);
    expect((await round(DISTRICT, district))?.code).toBeNull();
    expect((await round(LEAD, school))?.feeds?.name).toBe('District Expo');
    await feed(school, null);
    expect((await round(LEAD, school))?.feeds).toBeNull();
  });

  it('marks who goes through, and the next round sees only the count', async () => {
    await setRound(school, 'school');
    await setRound(district, 'district', DISTRICT);
    await feed(school, await openCode(district, DISTRICT));
    const save = async (name: string) =>
      (
        await one(
          t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
            school,
            JSON.stringify({ name })
          ])
        )
      ).id;
    const car = await save('Solar car');
    const arm = await save('Robot arm');
    const kite = await save('Kite');
    await save('Not judged');
    const { id: idea } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_stand_criterion($1, null, 'The idea', 10) as id`,
        [school]
      )
    );
    const score = (s: string, p: number) =>
      t.as(JUDGE, `select public.score_stand($1, $2::jsonb)`, [s, JSON.stringify({ [idea]: p })]);
    await score(car, 9); // 90%
    await score(arm, 7); // 70%
    await score(kite, 4); // 40%
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      school,
      JSON.stringify([
        { kind: 'gold', min: 80 },
        { kind: 'silver', min: 70 },
        { kind: 'bronze', min: 60 }
      ])
    ]);
    const goes = async () =>
      Object.fromEntries(
        ((await round(LEAD, school))?.projects ?? []).map((p) => [p.name, p.goes])
      );
    // No rule yet: nobody goes.
    expect(Object.values(await goes())).toEqual([false, false, false, false]);

    await expect(rule(school, { by: 'band', band: 'platinum' })).rejects.toThrow(/gold, silver/);
    await expect(rule(school, { by: 'top', top: 0 })).rejects.toThrow(/1 to 50/);
    await expect(rule(school, { by: 'luck' })).rejects.toThrow(/band or the top/);
    await expect(rule(school, { by: 'top', top: 2 }, DISTRICT)).rejects.toThrow(/organiser/);

    await rule(school, { by: 'band', band: 'silver' });
    expect(await goes()).toEqual({
      'Solar car': true,
      'Robot arm': true,
      Kite: false,
      'Not judged': false
    });
    await rule(school, { by: 'top', top: 1 });
    expect(await goes()).toMatchObject({ 'Solar car': true, 'Robot arm': false });

    // The district sees how many the school sends, never which projects.
    const next = await round(DISTRICT, district);
    expect(next?.fed_by).toEqual([{ name: 'Hill School Expo', round: 'school', going: 1 }]);
    expect(JSON.stringify(next)).not.toContain('Solar car');
    expect(next?.projects).toEqual([]);
  });

  it('is closed with its module off', async () => {
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_series' and kind = 'club'`
    );
    await expect(setRound(school, 'school')).rejects.toThrow(/switched off/);
    expect((await round(LEAD, school))?.on).toBe(false);
  });
});
