// Levels that feed the next one (migration 0430; event builder EV-90, EV-SF-d1): the next round's
// organiser makes a round code with the rule for going through, the earlier round links with it,
// and once the earlier round's results are published the chosen projects are invited. No marks,
// members or learners reach the next round's organiser.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SCHOOL = '00000000-0000-4000-8000-000000000011';
const DISTRICT = '00000000-0000-4000-8000-000000000012';
const JUDGE = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let schoolOrg: string;
let districtOrg: string;
let fair: string;
let district: string;
let klass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (p: Promise<{ id: string }[]>) => (await one(p)).id;

const org = (name: string, verified = true) =>
  id(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', $1, 'Gauteng', case when $2 then now() end,
         case when $2 then 'official_email'::public.verification_route end) returning id`,
      [name, verified]
    )
  );
const event = (o: string, name: string) =>
  id(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, $2, 'robot_timed', array['4-6', '7-9'], now() - interval '1 day',
         now() + interval '9 days', public.new_invite_code(), 'open', 'public') returning id`,
      [o, name]
    )
  );

interface Chosen {
  stand: string;
  name: string;
  category: string;
  band: string | null;
  invited: boolean;
}
interface Link {
  id: string;
  code: string | null;
  rule: string;
  event: string | null;
  organisation: string | null;
  published: boolean;
  chosen: Chosen[];
  invited?: number;
}
interface Series {
  on: boolean;
  may: boolean;
  level: string | null;
  fed_by: Link[];
  feeds: Link | null;
}
const series = async (who: string, comp: string) =>
  (await one(t.as<{ v: Series | null }>(who, `select public.event_series($1) as v`, [comp]))).v;
const makeCode = (rule: string, band: string | null, top: number | null, who = DISTRICT) =>
  t.as<{ v: string }>(who, `select public.make_series_code($1, $2, $3, $4) as v`, [
    district,
    rule,
    band,
    top
  ]);
const link = (code: string, who = SCHOOL, comp = fair) =>
  t.as(who, `select public.join_series($1, $2)`, [code, comp]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SCHOOL]: 'school@example.org',
    [DISTRICT]: 'district@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [SCHOOL, DISTRICT, JUDGE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  schoolOrg = await org('Hill Club');
  districtOrg = await org('District Fair Club');
  for (const [o, u] of [
    [schoolOrg, SCHOOL],
    [districtOrg, DISTRICT]
  ] as const)
    await t.owner(
      `insert into public.organisation_staff (organisation_id, user_id, role)
       values ($1, $2, 'admin')`,
      [o, u]
    );
  klass = await id(
    t.as<{ id: string }>(SCHOOL, `select public.create_class($1, 'Club A', '5-6', 'en') as id`, [
      schoolOrg
    ])
  );
  fair = await event(schoolOrg, 'Hill Science Fair');
  district = await event(districtOrg, 'District Expo');
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    fair,
    JUDGE
  ]);
});

/** A team's project at the school fair, its learner in the given grade. */
async function project(name: string, grade: number) {
  const learner = await id(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', $2) returning id`,
      [`${name} kid`, grade]
    )
  );
  const team = await id(
    t.owner<{ id: string }>(
      `insert into public.competition_teams (competition_id, class_id, name)
       values ($1, $2, $3) returning id`,
      [fair, klass, `Team ${name}`]
    )
  );
  await t.owner(
    `insert into public.competition_team_members (team_id, competition_id, learner_id)
     values ($1, $2, $3)`,
    [team, fair, learner]
  );
  return id(
    t.as<{ id: string }>(SCHOOL, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
      fair,
      JSON.stringify({ name, team })
    ])
  );
}

/** Four projects scored 90, 75, 65 (grade 5) and 85 (grade 8), an exhibitor's stand, bands set. */
async function judged() {
  const crit = await id(
    t.as<{ id: string }>(SCHOOL, `select public.save_stand_criterion($1, null, 'Idea', 20) as id`, [
      fair
    ])
  );
  const marks: [string, number, number][] = [
    ['Solar car', 5, 18],
    ['Kite', 5, 15],
    ['Wind vane', 5, 13],
    ['Water filter', 8, 17]
  ];
  for (const [name, grade, points] of marks) {
    const s = await project(name, grade);
    await t.as(JUDGE, `select public.score_stand($1, $2::jsonb)`, [
      s,
      JSON.stringify({ [crit]: points })
    ]);
  }
  const shop = await id(
    t.as<{ id: string }>(SCHOOL, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
      fair,
      JSON.stringify({ name: 'Science shop' })
    ])
  );
  await t.as(JUDGE, `select public.score_stand($1, $2::jsonb)`, [
    shop,
    JSON.stringify({ [crit]: 20 })
  ]);
  await t.as(SCHOOL, `select public.save_medal_bands($1, $2::jsonb, true)`, [
    fair,
    JSON.stringify([
      { kind: 'gold', min: 80 },
      { kind: 'silver', min: 70 },
      { kind: 'bronze', min: 60 }
    ])
  ]);
}

describe('levels that feed the next one (EV-SF-d1)', () => {
  it('links two rounds and invites the projects with at least silver once results are out', async () => {
    await t.as(SCHOOL, `select public.set_series_level($1, 'school')`, [fair]);
    await t.as(DISTRICT, `select public.set_series_level($1, 'district')`, [district]);
    await expect(
      t.as(SCHOOL, `select public.set_series_level($1, 'galactic')`, [fair])
    ).rejects.toThrow(/school, district/);
    const { v: code } = await one(makeCode('band', 'silver', null));
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    expect((await series(DISTRICT, district))?.fed_by[0]).toMatchObject({ code, event: null });

    await judged();
    expect(await one(link(code.toLowerCase()) as Promise<unknown[]>)).toBeTruthy();
    // A code works once.
    await expect(link(code)).rejects.toThrow(/no such round code/);

    // Nothing chosen and no invites before the school publishes its results.
    let d = await series(DISTRICT, district);
    expect(d?.fed_by[0]).toMatchObject({
      code: null,
      event: 'Hill Science Fair',
      organisation: 'Hill Club',
      published: false,
      chosen: []
    });
    const linkId = d?.fed_by[0]?.id ?? '';
    await expect(
      t.as(DISTRICT, `select public.invite_series_projects($1)`, [linkId])
    ).rejects.toThrow(/aren't published/);

    await t.as(SCHOOL, `select public.publish_stand_results($1, true)`, [fair]);
    d = await series(DISTRICT, district);
    const chosen = d?.fed_by[0]?.chosen ?? [];
    expect(chosen.map((c) => [c.name, c.category, c.band]).sort()).toEqual([
      ['Kite', '4-6', 'silver'],
      ['Solar car', '4-6', 'gold'],
      ['Water filter', '7-9', 'gold']
    ]);
    // Never a mark, a team, a member or a learner.
    const noIds = JSON.stringify(d, (k, v: unknown) => (k === 'id' || k === 'stand' ? '' : v));
    expect(noIds).not.toMatch(/Team |kid|90|75|85|18|15|17/);
    // The school sees the same list and the next round's name.
    const s = await series(SCHOOL, fair);
    expect(s?.feeds).toMatchObject({ event: 'District Expo', rule: 'band', published: true });
    expect(s?.feeds?.chosen).toHaveLength(3);

    const { n } = await one(
      t.as<{ n: number }>(DISTRICT, `select public.invite_series_projects($1) as n`, [linkId])
    );
    expect(n).toBe(3);
    expect((await series(SCHOOL, fair))?.feeds?.chosen.every((c) => c.invited)).toBe(true);
    expect((await series(DISTRICT, district))?.fed_by[0]?.invited).toBe(3);

    // A stranger and the judge see nothing and change nothing.
    expect(await series(STRANGER, district)).toBeNull();
    expect(await series(JUDGE, fair)).toBeNull();
    await expect(
      t.as(STRANGER, `select public.invite_series_projects($1)`, [linkId])
    ).rejects.toThrow(/only the event's organiser/);
    await expect(t.as(STRANGER, `select public.remove_series_link($1)`, [linkId])).rejects.toThrow(
      /only a round's organiser/
    );

    // Either organiser removes the link; the invites go with it.
    await t.as(SCHOOL, `select public.remove_series_link($1)`, [linkId]);
    expect((await series(DISTRICT, district))?.fed_by).toEqual([]);
    expect(
      (
        await t.owner<{ n: number }>(`select count(*)::int as n from public.event_series_invites`)
      )[0]?.n
    ).toBe(0);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.series%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.series_level',
      'events.series_level',
      'events.series_code',
      'events.series_linked',
      'events.series_invited',
      'events.series_removed'
    ]);
  });

  it('chooses the top N in each category', async () => {
    const { v: code } = await one(makeCode('top', null, 1));
    await judged();
    await link(code);
    await t.as(SCHOOL, `select public.publish_stand_results($1, true)`, [fair]);
    const chosen = (await series(DISTRICT, district))?.fed_by[0]?.chosen ?? [];
    expect(chosen.map((c) => c.name)).toEqual(['Solar car', 'Water filter']);
    await expect(makeCode('top', null, 51)).rejects.toThrow(/top 1 to 50/);
    await expect(makeCode('band', null, null)).rejects.toThrow(/lowest band/);
    await expect(makeCode('random', null, null)).rejects.toThrow(/by band or the top/);
  });

  it('needs verified organisations, the module and an exhibition; a round feeds one next round', async () => {
    const { v: code } = await one(makeCode('band', 'gold', null));
    // Only the round's own organiser links it.
    await expect(link(code, DISTRICT)).rejects.toThrow(/only the event's organiser/);
    await expect(link(code, SCHOOL, district)).rejects.toThrow(/only the event's organiser/);
    await link(code);
    const { v: again } = await one(makeCode('band', 'gold', null));
    await expect(link(again)).rejects.toThrow(/already feeds/);

    // An organisation not yet verified can't be a round.
    const unverified = await org('New Club', false);
    await t.owner(
      `insert into public.organisation_staff (organisation_id, user_id, role)
       values ($1, $2, 'admin')`,
      [unverified, STRANGER]
    );
    const theirs = await event(unverified, 'New Fair');
    await expect(
      t.as(STRANGER, `select public.make_series_code($1, 'band', 'gold', null)`, [theirs])
    ).rejects.toThrow(/verified organisation/);
    await expect(
      t.as(STRANGER, `select public.join_series($1, $2)`, [again, theirs])
    ).rejects.toThrow(/verified organisation/);

    // The module switched off for clubs stops every change.
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_series' and kind = 'club'`
    );
    await expect(makeCode('band', 'gold', null)).rejects.toThrow(/switched off/);
    expect((await series(DISTRICT, district))?.on).toBe(false);
  });
});
