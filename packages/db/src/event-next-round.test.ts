// Levels that feed the next one (migration 0436; event builder EV-90, EV-SF-d1): the earlier
// round's organiser gives a one-time code, the next round's organiser links with it, chooses who
// goes through (a band or the top N per category) and invites; the class's teacher accepts, which
// enters the same team and project in the next round.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const DISTRICT = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let school: string;
let klass: string;
let fair: string;
let district: string;
let stands: Record<string, string>;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const val = async <T>(who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ v: T }>(who, sql, params))).v;

interface Rounds {
  on: boolean;
  rule: { by: string; band?: string; n?: number } | null;
  code: string | null;
  next: { link: string; name: string } | null;
  from: { link: string; name: string; published: boolean }[];
  invites: {
    id: string;
    name: string;
    category: string;
    band: string | null;
    place: number | null;
    status: string;
    school: string;
  }[];
}
const rounds = (who: string, comp: string) =>
  val<Rounds | null>(who, `select public.event_rounds($1) as v`, [comp]);

async function enrol(name: string) {
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      klass
    ])
  );
  return (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 5, 'robot', 'en', $3, 'female') as id`,
        [enrol_token, name, NOTICE]
      )
    )
  ).id;
}
const event = async (org: string, name: string, entry = 'open') =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility, entry)
         values ($1, $2, 'robot_timed', array['4-6'], now() - interval '1 day',
           now() + interval '9 days', $3, 'open', 'public', $4)
         returning id`,
        [org, name, name === 'School fair' ? 'BCDFGHJK' : 'BCDFGHJL', entry]
      )
    )
  ).id;

beforeEach(async () => {
  t = await TestDb.create({
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [DISTRICT]: 'district@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [LEAD, TEACHER, DISTRICT, STRANGER, PARENT]) {
    await t.as(u, `select public.touch_adult()`);
  }
  const org = async (who: string, kind: string, name: string) => {
    const { id } = await one(
      t.as<{ id: string }>(
        who,
        `select public.register_organisation($1, $2, 'Gauteng', $3, null) as id`,
        [kind, name, kind === 'school' ? '700111222' : null]
      )
    );
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email'
        where id = $1`,
      [id]
    );
    return id;
  };
  school = await org(LEAD, 'school', 'Sunrise Primary');
  const districtOrg = await org(DISTRICT, 'club', 'District Science Club');
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  const learners = [await enrol('Zee'), await enrol('Amo'), await enrol('Lu')];
  fair = await event(school, 'School fair');
  district = await event(districtOrg, 'District expo', 'invited');
  // Three projects with marks: Solar car 90%, Water filter 72%, Kite 40%.
  const { id: crit } = await one(
    t.owner<{ id: string }>(
      `insert into public.event_stand_criteria (competition_id, name, max_points)
       values ($1, 'Overall', 10) returning id`,
      [fair]
    )
  );
  stands = {};
  for (const [i, [name, points]] of (
    [
      ['Solar car', 9],
      ['Water filter', 7],
      ['Kite', 4]
    ] as const
  ).entries()) {
    const { id: team } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, class_id, name)
         values ($1, $2, $3) returning id`,
        [fair, klass, `Team ${name}`]
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id)
       values ($1, $2, $3)`,
      [team, fair, learners[i]]
    );
    const { id: stand } = await one(
      t.owner<{ id: string }>(
        `insert into public.event_stands (competition_id, name, about, team_id)
         values ($1, $2, 'About it', $3) returning id`,
        [fair, name, team]
      )
    );
    await t.owner(
      `insert into public.event_stand_scores (stand_id, criterion_id, judge, points)
       values ($1, $2, $3, $4)`,
      [stand, crit, LEAD, points]
    );
    stands[name] = stand;
  }
  await t.owner(
    `update public.competitions set medal_bands = '[{"kind":"gold","min":80},
       {"kind":"silver","min":70},{"kind":"bronze","min":60}]'::jsonb where id = $1`,
    [fair]
  );
});

const link = async () => {
  const code = await val<string>(LEAD, `select public.make_next_round_code($1) as v`, [fair]);
  await t.as(DISTRICT, `select public.link_next_round($1, $2)`, [district, code]);
  return code;
};
const publish = () =>
  t.owner(`update public.competitions set stand_results_at = now() where id = $1`, [fair]);

describe('levels that feed the next one (EV-90)', () => {
  it('links rounds with a one-time code, organisers only', async () => {
    await expect(t.as(STRANGER, `select public.make_next_round_code($1)`, [fair])).rejects.toThrow(
      /organiser/
    );
    const code = await val<string>(LEAD, `select public.make_next_round_code($1) as v`, [fair]);
    expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$/);
    expect((await rounds(LEAD, fair))?.code).toBe(code);
    await expect(t.as(LEAD, `select public.make_next_round_code($1)`, [fair])).rejects.toThrow(
      /already feeds/
    );
    await expect(t.as(LEAD, `select public.link_next_round($1, $2)`, [fair, code])).rejects.toThrow(
      /its own next round/
    );
    await expect(
      t.as(STRANGER, `select public.link_next_round($1, $2)`, [district, code])
    ).rejects.toThrow(/organiser/);
    await t.as(DISTRICT, `select public.link_next_round($1, $2)`, [district, code.toLowerCase()]);
    expect((await rounds(LEAD, fair))?.next?.name).toBe('District expo');
    expect((await rounds(DISTRICT, district))?.from).toEqual([
      expect.objectContaining({ name: 'School fair', published: false })
    ]);
    await expect(
      t.as(DISTRICT, `select public.link_next_round($1, $2)`, [district, code])
    ).rejects.toThrow(/no such next-round code/);
    expect(await rounds(STRANGER, district)).toBeNull();
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action like 'events.next_round_%'`
    );
    expect(audit?.n).toBe(2);
  });

  it('refuses an unverified organisation and a switched-off module', async () => {
    await t.owner(
      `update public.organisations set verified_at = null, verified_route = null where id = $1`,
      [school]
    );
    await expect(t.as(LEAD, `select public.make_next_round_code($1)`, [fair])).rejects.toThrow(
      /verified/
    );
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email' where id = $1`,
      [school]
    );
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_next_round' and kind = 'school'`
    );
    await expect(t.as(LEAD, `select public.make_next_round_code($1)`, [fair])).rejects.toThrow(
      /switched off/
    );
  });

  it('checks the rule and invites only once the earlier results are published', async () => {
    await link();
    const rule = (r: unknown) =>
      t.as(DISTRICT, `select public.save_next_round_rule($1, $2::jsonb)`, [
        district,
        JSON.stringify(r)
      ]);
    await expect(rule({ by: 'band', band: 'platinum' })).rejects.toThrow(/gold, silver/);
    await expect(rule({ by: 'top', n: 0 })).rejects.toThrow(/top 1 to 20/);
    await expect(rule({ by: 'luck' })).rejects.toThrow(/by band or the top/);
    await expect(t.as(DISTRICT, `select public.invite_next_round($1)`, [district])).rejects.toThrow(
      /choose who goes through/
    );
    await rule({ by: 'band', band: 'silver' });
    expect(
      await val<number>(DISTRICT, `select public.invite_next_round($1) as v`, [district])
    ).toBe(0);
    await publish();
    expect(
      await val<number>(DISTRICT, `select public.invite_next_round($1) as v`, [district])
    ).toBe(2);
    const r = await rounds(DISTRICT, district);
    expect(r?.invites.map((i) => [i.name, i.band, i.place, i.school])).toEqual([
      ['Solar car', 'gold', 1, 'Sunrise Primary'],
      ['Water filter', 'silver', 2, 'Sunrise Primary']
    ]);
    // Asked again with a wider rule: only the new project is added.
    await rule({ by: 'top', n: 3 });
    expect(
      await val<number>(DISTRICT, `select public.invite_next_round($1) as v`, [district])
    ).toBe(1);
  });

  it('hides the place when the earlier round shows bands only', async () => {
    await link();
    await t.owner(`update public.competitions set bands_only = true where id = $1`, [fair]);
    await publish();
    await t.as(DISTRICT, `select public.save_next_round_rule($1, '{"by":"top","n":1}'::jsonb)`, [
      district
    ]);
    await t.as(DISTRICT, `select public.invite_next_round($1)`, [district]);
    expect((await rounds(DISTRICT, district))?.invites).toEqual([
      expect.objectContaining({ name: 'Solar car', band: 'gold', place: null })
    ]);
  });

  it('the teacher accepts: the same team and project enter the next round', async () => {
    await link();
    await publish();
    await t.as(DISTRICT, `select public.save_next_round_rule($1, '{"by":"top","n":2}'::jsonb)`, [
      district
    ]);
    await t.as(DISTRICT, `select public.invite_next_round($1)`, [district]);
    const mine = await val<{ id: string; name: string; members: number; event_name: string }[]>(
      TEACHER,
      `select public.my_next_round_invites() as v`
    );
    mine.sort((a, b) => a.name.localeCompare(b.name));
    expect(mine.map((i) => [i.name, i.members, i.event_name])).toEqual([
      ['Solar car', 1, 'District expo'],
      ['Water filter', 1, 'District expo']
    ]);
    expect(await val<unknown[]>(STRANGER, `select public.my_next_round_invites() as v`)).toEqual(
      []
    );
    const car = mine.find((i) => i.name === 'Solar car')?.id ?? '';
    const filter = mine.find((i) => i.name === 'Water filter')?.id ?? '';
    await expect(
      t.as(STRANGER, `select public.answer_next_round($1, true)`, [car])
    ).rejects.toThrow(/class's teacher/);
    const team = await val<string>(TEACHER, `select public.answer_next_round($1, true) as v`, [
      car
    ]);
    const [entered] = await t.owner<{ name: string; members: number; stand: string }>(
      `select t.name, (select count(*)::int from public.competition_team_members m
                        where m.team_id = t.id) as members,
              (select s.name from public.event_stands s where s.team_id = t.id) as stand
         from public.competition_teams t where t.id = $1 and t.competition_id = $2`,
      [team, district]
    );
    expect(entered).toEqual({ name: 'Team Solar car', members: 1, stand: 'Solar car' });
    // The invited event now takes the class.
    const [group] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.competition_groups
        where competition_id = $1 and class_id = $2`,
      [district, klass]
    );
    expect(group?.n).toBe(1);
    await expect(t.as(TEACHER, `select public.answer_next_round($1, true)`, [car])).rejects.toThrow(
      /already answered/
    );
    expect(
      await val<string | null>(TEACHER, `select public.answer_next_round($1, false) as v`, [filter])
    ).toBeNull();
    expect((await rounds(DISTRICT, district))?.invites.map((i) => i.status)).toEqual([
      'accepted',
      'declined'
    ]);
  });

  it('unlinking drops unanswered invitations and keeps entered teams', async () => {
    await link();
    await publish();
    await t.as(DISTRICT, `select public.save_next_round_rule($1, '{"by":"top","n":2}'::jsonb)`, [
      district
    ]);
    await t.as(DISTRICT, `select public.invite_next_round($1)`, [district]);
    const [first] = await val<{ id: string }[]>(
      TEACHER,
      `select public.my_next_round_invites() as v`
    );
    await t.as(TEACHER, `select public.answer_next_round($1, true)`, [first?.id]);
    const linkId = (await rounds(LEAD, fair))?.next?.link ?? '';
    await expect(t.as(STRANGER, `select public.unlink_next_round($1)`, [linkId])).rejects.toThrow(
      /either round/
    );
    await t.as(LEAD, `select public.unlink_next_round($1)`, [linkId]);
    const r = await rounds(DISTRICT, district);
    expect(r?.from).toEqual([]);
    expect(r?.invites.map((i) => i.status)).toEqual(['accepted']);
    expect((await rounds(LEAD, fair))?.next).toBeNull();
    // The earlier round can feed another next round now.
    await t.as(LEAD, `select public.make_next_round_code($1)`, [fair]);
  });
});
