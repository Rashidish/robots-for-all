// Event builder EV-c (migration 0103): guest teams behind the guest_teams legal switch, with
// encrypted names, categories by the oldest member's birth year, consents per participant, the
// organiser's approval, and deletion 12 months after the event.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const COACH = '00000000-0000-4000-8000-000000000012';
const OTHER = '00000000-0000-4000-8000-000000000013';
let t: TestDb;
let comp: string;
let school: string;

const SETTINGS = {
  registration: {
    platform_teams: false,
    guest_teams: true,
    team_min: 2,
    team_max: 8,
    fields: [
      'team_name',
      'member_names',
      'birth_year',
      'school',
      'province',
      'coach_name',
      'coach_email'
    ],
    coach_min_age: 18,
    deadline_days: 0,
    max_teams: 2,
    approval: true
  },
  categories: {
    by: 'birth_year',
    ranges: [
      { id: 'junior', from: 2011, to: 2016 },
      { id: 'senior', from: 2007, to: 2010 }
    ]
  },
  consents: {
    kinds: ['take_part', 'media_outside_body'],
    wording_version: 2,
    parent_for_children: true
  }
};

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('guest_teams', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('guest_teams', true)`);
};
const settings = (s: unknown = SETTINGS, year = 2027) =>
  one(
    t.as<{ code: string }>(LEAD, `select public.set_event_settings($1, $2, $3) as code`, [
      comp,
      JSON.stringify(s),
      year
    ])
  );
const member = (name: string, year: number, gender: 'female' | 'male' = 'female') => ({
  name_enc: Buffer.from(`sealed:${name}`).toString('hex'),
  birth_year: year,
  gender
});
const team = { name: 'Bolt Rhinos', school: 'Sunrise Primary', province: 'GP' };
const register = (
  code: string,
  members: unknown[],
  t2: Record<string, unknown> = team,
  coach = COACH
) =>
  one(
    t.service<{ id: string }>(
      `select public.register_guest_team(gen_random_uuid(), $1, $2, $3, $4, $5, 1) as id`,
      [coach, code, JSON.stringify(t2), JSON.stringify(members), Buffer.from('sealed:coach')]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [COACH]: 'coach@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, COACH, OTHER]) await t.as(u, `select public.touch_adult()`);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222', null) as id`
    )
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Robot Sprint', 'A timed run for schools.',
         'robot_timed', null, array['4-6'], now() - interval '1 day', now() + interval '10 days',
         1, 3, 'own', 'entrants') as id`,
      [school]
    )
  ));
});

/** The coach records every consent the event asks for each member (a parent's for children). */
const consentAll = async (team: string) => {
  const members = await t.as<{ id: string; child: boolean; needed: string[] }>(
    COACH,
    `select id, child, needed from public.guest_team_members($1)`,
    [team]
  );
  for (const m of members)
    for (const k of m.needed)
      await t.as(COACH, `select public.record_guest_consent($1, $2, $3)`, [
        m.id,
        k,
        m.child ? 'parent' : 'participant'
      ]);
};

describe('guest teams (EV-10, migration 0103)', () => {
  it('stay closed while the legal switch is off', async () => {
    await expect(settings()).rejects.toThrow(/waiting for the lawyer/);
    await settings({
      ...SETTINGS,
      registration: { ...SETTINGS.registration, guest_teams: false, platform_teams: true }
    });
    await switchOn();
    const { code } = await settings();
    expect(code).toMatch(/^[A-Z2-9]{10}$/);
    // The organiser reads the settings back (migration 0104); nobody else can.
    const setup = await one(
      t.as<{ guest_code: string; event_year: number; settings: unknown }>(
        LEAD,
        `select * from public.event_setup($1)`,
        [comp]
      )
    );
    expect(setup).toMatchObject({ guest_code: code, event_year: 2027, settings: SETTINGS });
    await expect(t.as(OTHER, `select * from public.event_setup($1)`, [comp])).rejects.toThrow(
      /only this competition/
    );
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    await t.as(ROOT, `select public.set_legal_switch('guest_teams', false)`);
    await expect(register(code, [member('A', 2012), member('B', 2013)])).rejects.toThrow(
      /waiting for the lawyer/
    );
    await expect(t.as(COACH, `select * from public.guest_event($1)`, [code])).rejects.toThrow(
      /waiting for the lawyer/
    );
  });

  it('register with exactly the fields asked, in the oldest member’s category', async () => {
    await switchOn();
    const { code } = await settings();
    await expect(register(code, [member('A', 2012), member('B', 2013)])).rejects.toThrow(
      /not open/
    );
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const ev = await one(
      t.as<{ name: string; teams: number; max_teams: number }>(
        COACH,
        `select * from public.guest_event($1)`,
        [code.toLowerCase()]
      )
    );
    expect(ev).toMatchObject({ name: 'Robot Sprint', teams: 0, max_teams: 2 });

    await expect(register(code, [member('A', 2012)])).rejects.toThrow(/2 to 8 members/);
    await expect(
      register(code, [{ birth_year: 2012, gender: 'male' }, member('B', 2013)])
    ).rejects.toThrow(/exactly the fields/);
    // Gender is always asked, female or male (EV-f part 3, migration 0114).
    const noGender: Record<string, unknown> = { ...member('A', 2012) };
    delete noGender['gender'];
    await expect(register(code, [noGender, member('B', 2013)])).rejects.toThrow(/female or male/);
    await expect(
      register(code, [{ ...member('A', 2012), gender: 'other' }, member('B', 2013)])
    ).rejects.toThrow(/female or male/);
    await expect(
      register(code, [member('A', 2012), member('B', 2013)], { name: 'X Team' })
    ).rejects.toThrow(/exactly the fields/);
    await expect(register(code, [member('A', 2004), member('B', 2013)])).rejects.toThrow(
      /no category fits/
    );

    const junior = await register(code, [member('A', 2012), member('B', 2014)]);
    await register(code, [member('C', 2013), member('D', 2009)], { ...team, name: 'Gear Owls' });
    await expect(
      register(code, [member('E', 2012), member('F', 2012)], { ...team, name: 'Third' })
    ).rejects.toThrow(/full/);

    const list = await t.as<{
      id: string;
      name: string;
      category: string;
      status: string;
      birth_years: number[];
      consents_missing: number;
    }>(
      LEAD,
      `select id, name, category, status, birth_years, consents_missing from public.guest_teams_for($1)`,
      [comp]
    );
    expect(list.map((x) => [x.name, x.category, x.status])).toEqual([
      ['Bolt Rhinos', 'junior', 'waiting'],
      ['Gear Owls', 'senior', 'waiting']
    ]);
    expect(list[0]?.consents_missing).toBe(4);
    await expect(t.as(OTHER, `select * from public.guest_teams_for($1)`, [comp])).rejects.toThrow(
      /organisers/
    );
    // No app role reads the tables, so the encrypted names never leave except through the service.
    await expect(t.as(LEAD, `select * from public.guest_members`)).rejects.toThrow(
      /permission denied/
    );
    expect(junior).toBeTruthy();
  });

  it('consents come from a parent for children, at the event’s wording version', async () => {
    await switchOn();
    const { code } = await settings();
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const id = await register(code, [member('A', 2009), member('B', 2012)], { ...team }, COACH);
    const members = await t.owner<{ id: string; birth_year: number }>(
      `select id, birth_year from public.guest_members where team_id = $1 order by seat`,
      [id]
    );
    const adultish = members[0];
    const child = members[1];
    if (!adultish || !child) throw new Error('no members');
    await expect(
      t.as(OTHER, `select public.record_guest_consent($1, 'take_part', 'parent')`, [child.id])
    ).rejects.toThrow(/coach/);
    await expect(
      t.as(COACH, `select public.record_guest_consent($1, 'take_part', 'participant')`, [child.id])
    ).rejects.toThrow(/parent consents/);
    await expect(
      t.as(COACH, `select public.record_guest_consent($1, 'results_public', 'parent')`, [child.id])
    ).rejects.toThrow(/doesn't ask/);
    // Born 2009: 18 in 2027, so they may consent themselves.
    await t.as(COACH, `select public.record_guest_consent($1, 'take_part', 'participant')`, [
      adultish.id
    ]);
    await t.as(COACH, `select public.record_guest_consent($1, 'take_part', 'parent')`, [child.id]);
    await t.as(COACH, `select public.record_guest_consent($1, 'media_outside_body', 'parent')`, [
      child.id
    ]);
    const seen = await t.as<{ seat: number; child: boolean; consents: string[] }>(
      COACH,
      `select seat, child, consents, needed from public.guest_team_members($1)`,
      [id]
    );
    expect(seen).toEqual([
      { seat: 1, child: false, consents: ['take_part'], needed: SETTINGS.consents.kinds },
      {
        seat: 2,
        child: true,
        consents: ['media_outside_body', 'take_part'],
        needed: SETTINGS.consents.kinds
      }
    ]);
    // Each locked name counts towards its key version (two members and the coach).
    expect(await t.service(`select * from public.name_key_counts()`)).toEqual([
      { key_version: 1, values_locked: 3 }
    ]);
    await expect(t.as(LEAD, `select * from public.guest_team_members($1)`, [id])).rejects.toThrow(
      /coach/
    );
    const mine = await one(
      t.as<{ consents_missing: number; status: string }>(
        COACH,
        `select * from public.my_guest_teams()`
      )
    );
    expect(mine).toMatchObject({ consents_missing: 1, status: 'waiting' });
    const v = await t.owner<{ version: number }>(
      `select distinct version from public.guest_consents`
    );
    expect(v).toEqual([{ version: 2 }]);
  });

  it('the organiser approves or refuses; the coach withdraws; names open only for the organiser', async () => {
    await switchOn();
    const { code } = await settings();
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const id = await register(code, [member('A', 2012), member('B', 2013)]);
    await expect(
      t.as(COACH, `select public.decide_guest_team($1, 'approved', null)`, [id])
    ).rejects.toThrow(/organisers/);
    await expect(
      t.as(LEAD, `select public.decide_guest_team($1, 'refused', '')`, [id])
    ).rejects.toThrow(/say why/);
    // Owner rule (migration 0105): no team takes part before every member's consents are in.
    await expect(
      t.as(LEAD, `select public.decide_guest_team($1, 'approved', null)`, [id])
    ).rejects.toThrow(/consents are recorded/);
    await consentAll(id);
    await t.as(LEAD, `select public.decide_guest_team($1, 'approved', null)`, [id]);
    // Approved guest teams count in the exports (EV-f part 3, migration 0114): two members, each
    // with a gender, but fewer than the minimum group, so the people counts are withheld.
    expect(
      await t.owner<{ gender: string }>(
        `select gender from public.guest_members where team_id = $1 order by seat`,
        [id]
      )
    ).toEqual([{ gender: 'female' }, { gender: 'female' }]);
    const out = await one(
      t.as<{ e: { participation: Record<string, unknown> } }>(
        LEAD,
        `select public.competition_event_exports($1) as e`,
        [comp]
      )
    );
    expect(out.e.participation).toMatchObject({
      teams: 1,
      participants: null,
      female: null,
      male: null,
      schools: 1
    });
    const names = await t.as<{ name_enc: Uint8Array; coach_name_enc: Uint8Array }>(
      LEAD,
      `select * from public.guest_names($1)`,
      [comp]
    );
    expect(names).toHaveLength(2);
    expect(Buffer.from(names[0]?.name_enc ?? []).toString()).toBe('sealed:A');
    await expect(t.as(COACH, `select * from public.guest_names($1)`, [comp])).rejects.toThrow(
      /organisers/
    );
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.settings',
      'events.guest_registered',
      'events.guest_approved',
      'events.guest_names_opened'
    ]);
    await t.as(COACH, `select public.decide_guest_team($1, 'withdrawn', null)`, [id]);
    expect(await t.as(LEAD, `select * from public.guest_names($1)`, [comp])).toHaveLength(0);
  });

  it('an approved team joins event day, checked in only with every consent (EV-f part 3b)', async () => {
    await switchOn();
    const { code } = await settings({
      ...SETTINGS,
      consents: {
        ...SETTINGS.consents,
        kinds: [...SETTINGS.consents.kinds, 'names_to_outside_body']
      }
    });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const id = await register(code, [member('A', 2012), member('B', 2013, 'male')]);
    await consentAll(id);
    await t.as(LEAD, `select public.decide_guest_team($1, 'approved', null)`, [id]);
    const { team: dayTeam } = await one(
      t.owner<{ team: string }>(
        `select id as team from public.competition_teams where guest_team_id = $1`,
        [id]
      )
    );
    // Withdrawn before event day: its event-day team goes too.
    const early = await register(code, [member('C', 2012), member('D', 2012)], {
      ...team,
      name: 'Gear Owls'
    });
    await consentAll(early);
    await t.as(LEAD, `select public.decide_guest_team($1, 'approved', null)`, [early]);
    await t.as(COACH, `select public.decide_guest_team($1, 'withdrawn', null)`, [early]);
    expect(
      await t.owner(`select id from public.competition_teams where guest_team_id = $1`, [early])
    ).toEqual([]);
    await t.as(LEAD, `select public.set_event_day($1, true, false, 1, 300)`, [comp]);
    const day = await one(
      t.as<{ d: { teams: Record<string, unknown>[] } }>(
        LEAD,
        `select public.competition_event_day($1) as d`,
        [comp]
      )
    );
    expect(day.d.teams).toEqual([
      expect.objectContaining({
        id: dayTeam,
        name: 'Bolt Rhinos',
        guest: true,
        school: 'Sunrise Primary',
        seats: 2,
        members: []
      })
    ]);
    // Verified and consented first: a consent gone missing stops the check-in.
    await t.owner(
      `delete from public.guest_consents where member_id in
         (select id from public.guest_members where team_id = $1 and seat = 1)`,
      [id]
    );
    await expect(t.as(LEAD, `select public.check_in_team($1, 'here')`, [dayTeam])).rejects.toThrow(
      /consents are recorded/
    );
    await consentAll(id);
    await t.as(LEAD, `select public.check_in_team($1, 'here')`, [dayTeam]);
    // Ranked in its own category, from the members' birth years.
    expect(
      await t.owner<{ c: string; b: string }>(
        `select public.team_category($1) as c, public.team_bracket($1) as b`,
        [dayTeam]
      )
    ).toEqual([{ c: 'junior', b: 'junior' }]);
    const out = await one(
      t.as<{ e: { team_list: Record<string, unknown>[]; participation: Record<string, unknown> } }>(
        LEAD,
        `select public.competition_event_exports($1) as e`,
        [comp]
      )
    );
    expect(out.e.team_list).toEqual([
      expect.objectContaining({
        team: 'Bolt Rhinos',
        guest: true,
        school: 'Sunrise Primary',
        members: 2
      })
    ]);
    expect(out.e.participation).toMatchObject({ teams: 1, teams_arrived: 1, schools: 1 });
    // A team that has taken part stays on event day.
    await expect(
      t.as(COACH, `select public.decide_guest_team($1, 'withdrawn', null)`, [id])
    ).rejects.toThrow(/already taken part/);
    // Scored, ranked and placed: the place is kept per team, as guests have no accounts.
    await t.owner(`update public.competition_teams set inspection = 'passed' where id = $1`, [
      dayTeam
    ]);
    await t.owner(
      `insert into public.competition_scores (id, competition_id, team_id, judge_id, head, run, time_ms, judged_at)
       values (gen_random_uuid(), $1, $2, $3, true, 1, 42000, now())`,
      [comp, dayTeam, LEAD]
    );
    await t.owner(
      `update public.competitions set closes_at = now() - interval '1 hour' where id = $1`,
      [comp]
    );
    await t.as(LEAD, `select public.confirm_competition_results($1)`, [comp]);
    expect(
      await t.owner(
        `select guest_team_id, place, bracket, team_name from public.competition_guest_awards`
      )
    ).toEqual([{ guest_team_id: id, place: 1, bracket: 'junior', team_name: 'Bolt Rhinos' }]);
    const after = await one(
      t.as<{ e: { winners: Record<string, unknown>[] } }>(
        LEAD,
        `select public.competition_event_exports($1) as e`,
        [comp]
      )
    );
    expect(after.e.winners).toEqual([
      expect.objectContaining({
        category: 'junior',
        place: 1,
        team: 'Bolt Rhinos',
        guest: true,
        guest_team: id,
        shared: [1, 2]
      })
    ]);
    // Part 3c: a name goes to the outside body only with that member's consent.
    await t.owner(
      `delete from public.guest_consents where kind = 'names_to_outside_body' and member_id in
         (select id from public.guest_members where team_id = $1 and seat = 2)`,
      [id]
    );
    expect(
      await t.owner<{ s: number[] }>(`select public.guest_shared_seats($1) as s`, [id])
    ).toEqual([{ s: [1] }]);
  });

  it('a coach accepts the event terms before registering, once published (EV-f part 3d)', async () => {
    await switchOn();
    const { code } = await settings();
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    await t.as(ROOT, `select public.publish_event_terms($1, 'Signed off in test.')`, [
      'Teams play fairly, follow the referees and keep each other safe at the venue.'
    ]);
    await expect(register(code, [member('A', 2012), member('B', 2013)])).rejects.toThrow(
      /terms and conditions first/
    );
    await t.as(COACH, `select public.accept_event_terms($1, 1, 0)`, [comp]);
    await register(code, [member('A', 2012), member('B', 2013)]);
  });

  it('are deleted 12 months after the event, or 24 if the organiser renews once', async () => {
    await switchOn();
    const { code } = await settings();
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const id = await register(code, [member('A', 2012), member('B', 2013)]);
    const after = await one(
      t.owner<{ months: number }>(
        `select (extract(year from age(delete_after, current_date)) * 12 + extract(month from age(delete_after, current_date)))::int as months from public.guest_teams`
      )
    );
    expect(after.months).toBe(12);
    expect(
      await one(t.as<{ n: number }>(LEAD, `select public.renew_guest_teams($1) as n`, [comp]))
    ).toEqual({ n: 1 });
    expect(
      await one(t.as<{ n: number }>(LEAD, `select public.renew_guest_teams($1) as n`, [comp]))
    ).toEqual({ n: 0 });
    await t.owner(`update public.guest_teams set delete_after = current_date - 1`);
    expect(
      await one(t.service<{ n: number }>(`select public.delete_expired_guest_teams() as n`))
    ).toEqual({ n: 1 });
    expect(await t.owner(`select * from public.guest_members where team_id = $1`, [id])).toEqual(
      []
    );
    await expect(t.as(LEAD, `select public.delete_expired_guest_teams()`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('teams per event (MOD-g4au, migration 0512)', () => {
  const limit = (level: string, value: number, kind: string | null, o: string | null) =>
    t.as(
      ROOT,
      `select public.set_module_limit('competitions.teams_per_event', $1, $2, $3, null, null, $4,
         'Testing teams per event')`,
      [level, kind, o, value]
    );
  const platformOnly = (maxTeams: number) => ({
    ...SETTINGS,
    registration: {
      ...SETTINGS.registration,
      guest_teams: false,
      platform_teams: true,
      max_teams: maxTeams
    }
  });
  const saved = async () =>
    (
      await one(
        t.owner<{ n: number }>(
          `select (event_settings #>> '{registration,max_teams}')::int as n
             from public.competitions where id = $1`,
          [comp]
        )
      )
    ).n;

  it('nothing set: up to 500 as today; above the value in use is refused in plain words', async () => {
    await settings(platformOnly(500));
    expect(await saved()).toBe(500);
    await expect(limit('platform', 501, null, null)).rejects.toThrow(/between 2 and 500/);

    await limit('organisation', 40, null, school);
    await expect(settings(platformOnly(41))).rejects.toThrow(
      /at most 40 teams here: choose 40 or fewer/
    );
    // Saved before the limit: the event keeps its number until it is saved again.
    expect(await saved()).toBe(500);
    await settings(platformOnly(40));
    expect(await saved()).toBe(40);
    await expect(
      settings({ ...SETTINGS, registration: { ...SETTINGS.registration, max_teams: 'lots' } })
    ).rejects.toThrow(/whole number/);
  });

  it('a kind of organisation: every school, and an organisation cannot widen it', async () => {
    await limit('kind', 20, 'school', null);
    await expect(settings(platformOnly(21))).rejects.toThrow(/at most 20 teams/);
    await settings(platformOnly(20));
    await expect(limit('organisation', 30, null, school)).rejects.toThrow(/level above/);
    // Settings without a registration block are not touched by the limit.
    await settings({ categories: SETTINGS.categories });
  });
});
