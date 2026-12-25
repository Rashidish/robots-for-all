// Event passes (migration 0281; event builder EV-33 to EV-35, EV-37): team and staff passes,
// codes checked by the database again, once a day, team check-in with members, guest teams only
// with consents, self check-in at the desk screen, cancelling a pass.
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const JUDGE = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let school: string;
let klass: string;
let comp: string;
const teams: Record<string, string> = {};

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2; volunteer-training tests check the refusals).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, JUDGE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  ));
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email'
      where id = $1`,
    [school]
  );
  for (const u of [TEACHER, JUDGE])
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, u]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Robot Race', 'A line race.',
         'robot_timed'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
  for (const name of ['Bolts', 'Nuts', 'Gears']) {
    const { id: learner } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
        [`${name}-kid`]
      )
    );
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      learner
    ]);
    teams[name] = (
      await one(
        t.as<{ id: string }>(
          TEACHER,
          `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
          [comp, klass, name, `{${learner}}`]
        )
      )
    ).id;
  }
});

const eventDay = () => t.as(LEAD, `select public.set_event_day($1, true, true, 2, 120)`, [comp]);

interface Pass {
  pass: string;
  kind: string;
  team: string | null;
  team_name: string | null;
  roles: string[] | null;
  secret: string;
  arrived?: boolean;
  members?: { id: string; nickname: string }[] | null;
}
const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const mac = (secret: string, text: string) =>
  createHmac('sha256', b64(secret)).update(text).digest().subarray(0, 12).toString('base64url');
const code = (p: Pass, ms = Date.now()) => {
  const w = String(Math.floor(ms / 10_000));
  return `rfa-pass:${p.pass}.${w}.${mac(p.secret, `${p.pass}.${w}`)}`;
};
const printed = (p: Pass) => `rfa-pass:${p.pass}.p.${mac(p.secret, `${p.pass}.p`)}`;
const deskCode = (secret: string, ms = Date.now()) => {
  const w = String(Math.floor(ms / 30_000));
  return `rfa-desk:${comp}.${w}.${mac(secret, `${comp}.${w}`)}`;
};
const mine = async (user: string) =>
  (await one(t.as<{ p: Pass[] }>(user, `select public.my_event_passes() as p`))).p;
const keys = async (user = JUDGE) =>
  (await one(t.as<{ p: Pass[] }>(user, `select public.event_pass_keys($1) as p`, [comp]))).p;
const send = async (scans: unknown[], user = JUDGE) =>
  (
    await one(
      t.as<{ r: { ok: boolean; flagged?: boolean; reason?: string }[] }>(
        user,
        `select public.record_pass_scans($1, $2::jsonb) as r`,
        [comp, JSON.stringify(scans)]
      )
    )
  ).r;
const checkedIn = async (team: string) =>
  (
    await one(
      t.owner<{ c: string | null }>(
        `select checked_in as c from public.competition_teams where id = $1`,
        [team]
      )
    )
  ).c;

describe('event passes (EV-33 to EV-37)', () => {
  it("the database HMAC matches the phones' (RFC 4231 test case 2)", async () => {
    const [r] = await t.owner<{ h: string }>(
      `select encode(public.hmac_sha256(convert_to('Jefe', 'UTF8'),
         convert_to('what do ya want for nothing?', 'UTF8')), 'hex') as h`
    );
    expect(r?.h).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });

  it("teachers hold their team's pass, organisers and volunteers a staff pass; no names", async () => {
    expect(await mine(STRANGER)).toEqual([]);
    expect(await mine(TEACHER)).toEqual([]); // not until event day is on
    await eventDay();
    const teacher = await mine(TEACHER);
    expect(teacher.map((p) => [p.kind, p.team_name]).sort()).toEqual([
      ['team', 'Bolts'],
      ['team', 'Gears'],
      ['team', 'Nuts']
    ]);
    const judge = await mine(JUDGE);
    expect(judge.find((p) => p.kind === 'staff')?.roles).toEqual([
      'judge',
      'referee',
      'inspector',
      'scorekeeper'
    ]);
    const lead = await mine(LEAD);
    expect(lead.find((p) => p.kind === 'staff')?.roles).toEqual(['organiser']);
    // Asking again gives the same passes.
    expect((await mine(TEACHER)).map((p) => p.pass).sort()).toEqual(
      teacher.map((p) => p.pass).sort()
    );
    expect(JSON.stringify(teacher)).not.toMatch(/kid/);
  });

  it('a pass says whether its team name has passed its check, for Read aloud (EV-VA-c)', async () => {
    await eventDay();
    await t.owner(`update public.competition_teams set needs_check = true where id = $1`, [
      teams['Nuts']
    ]);
    const passes = (await mine(TEACHER)) as (Pass & { team_checked?: boolean })[];
    expect(passes.map((p) => [p.team_name, p.team_checked]).sort()).toEqual([
      ['Bolts', true],
      ['Gears', true],
      ['Nuts', false]
    ]);
    const staff = (await mine(LEAD)).find((p) => p.kind === 'staff') as Pass & {
      team_checked?: boolean | null;
    };
    expect(staff.team_checked ?? null).toBeNull();
  });

  it('only the check-in desk gets the keys; downloads are audited', async () => {
    await eventDay();
    await expect(keys(TEACHER)).rejects.toThrow(/check-in desk/);
    await expect(keys(STRANGER)).rejects.toThrow(/check-in desk/);
    const k = await keys();
    expect(k.filter((p) => p.kind === 'team')).toHaveLength(3);
    expect(k.every((p) => p.arrived === false)).toBe(true);
    // The desk ticks a team's members (0282): nicknames, as event day shows them.
    expect(k.find((p) => p.team_name === 'Bolts')?.members?.map((x) => x.nickname)).toEqual([
      'Bolts-kid'
    ]);
    expect(k.find((p) => p.kind === 'staff')?.members).toBeNull();
    const [a] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'passes.keys'`
    );
    expect(a?.n).toBe(1);
  });

  it('a team pass checks the team in with its members; a second arrival today is flagged', async () => {
    await eventDay();
    const bolts = (await keys()).find((p) => p.team_name === 'Bolts') as Pass;
    const [kid] = await t.owner<{ id: string }>(
      `select learner_id as id from public.competition_team_members where team_id = $1`,
      [bolts.team]
    );
    const at = new Date().toISOString();
    const r = await send([
      { code: code(bolts), at, direction: 'in', present: [kid?.id, crypto.randomUUID()] }
    ]);
    expect(r).toEqual([{ ok: true, pass: bolts.pass, flagged: false }]);
    expect(await checkedIn(bolts.team as string)).toBe('here');
    const [scan] = await t.owner<{ present: string[]; by_user: string; method: string }>(
      `select present, by_user, method from public.event_pass_scans`
    );
    expect(scan).toEqual({ present: [kid?.id], by_user: JUDGE, method: 'scan' });
    // The printed pass, the same day, at another desk: recorded and flagged.
    expect(await send([{ code: printed(bolts), at, direction: 'in' }])).toEqual([
      { ok: true, pass: bolts.pass, flagged: true }
    ]);
    // Leaving is not flagged.
    expect((await send([{ code: code(bolts), at, direction: 'out' }]))[0]?.flagged).toBe(false);
    expect((await keys()).find((p) => p.pass === bolts.pass)?.arrived).toBe(true);
  });

  it("refuses forged, stale, cancelled and other events' codes; only the desk sends", async () => {
    await eventDay();
    const [p] = (await keys()).filter((x) => x.kind === 'team') as [Pass];
    const at = new Date().toISOString();
    const forged = code(p).slice(0, -2) + (code(p).endsWith('AA') ? 'BB' : 'AA');
    const stale = code(p, Date.now() - 5 * 60_000);
    const r = await send([
      { code: forged, at },
      { code: stale, at },
      { code: 'rfa-team:' + p.team, at },
      { code: code(p), at: new Date(Date.now() - 3 * 86_400_000).toISOString() }
    ]);
    expect(r.map((x) => x.reason)).toEqual(['code', 'code', 'code', 'code']);
    // Scanned offline: the code's window matches the time of the scan, not of sending.
    const then = Date.now() - 3_600_000;
    expect((await send([{ code: code(p, then), at: new Date(then).toISOString() }]))[0]?.ok).toBe(
      true
    );
    await expect(send([{ code: code(p), at }], TEACHER)).rejects.toThrow(/check-in desk/);
    await t.as(LEAD, `select public.cancel_event_pass($1)`, [p.pass]);
    await expect(t.as(JUDGE, `select public.cancel_event_pass($1)`, [p.pass])).rejects.toThrow(
      /organiser/
    );
    expect((await send([{ code: code(p), at }]))[0]?.reason).toBe('code');
    // A new pass for the team is made.
    const again = (await keys()).find((x) => x.team === p.team);
    expect(again?.pass).not.toBe(p.pass);
  });

  it("a guest team arrives only once every member's consents are recorded", async () => {
    await eventDay();
    await t.owner(
      `update public.competitions
          set event_settings = '{"consents": {"kinds": ["take_part"], "wording_version": 1}}'
        where id = $1`,
      [comp]
    );
    const [g] = await t.owner<{ id: string }>(
      `insert into public.guest_teams (competition_id, name, coach_user_id, key_version, status,
         delete_after) values ($1, 'Visitors', $2, 1, 'waiting', current_date + 365) returning id`,
      [comp, STRANGER]
    );
    const [m] = await t.owner<{ id: string }>(
      `insert into public.guest_members (team_id, seat, birth_year) values ($1, 1, 2014) returning id`,
      [g?.id]
    );
    const consent = (version: number) =>
      t.owner(
        `insert into public.guest_consents (member_id, kind, version, given_by)
         values ($1, 'take_part', $2, 'parent')`,
        [m?.id, version]
      );
    await consent(1);
    await t.owner(`update public.guest_teams set status = 'approved' where id = $1`, [g?.id]);
    // The consent wording changes after approval: the members' consents are needed again.
    await t.owner(
      `update public.competitions
          set event_settings = '{"consents": {"kinds": ["take_part"], "wording_version": 2}}'
        where id = $1`,
      [comp]
    );
    const pass = (await mine(STRANGER)).find((p) => p.team_name === 'Visitors') as Pass;
    expect(pass).toBeDefined();
    const at = new Date().toISOString();
    expect(await send([{ code: code(pass), at, present_count: 1 }])).toEqual([
      { ok: false, pass: pass.pass, reason: 'consents' }
    ]);
    expect(await checkedIn(pass.team as string)).toBeNull();
    await consent(2);
    expect((await send([{ code: code(pass), at, present_count: 1 }]))[0]?.ok).toBe(true);
    expect(await checkedIn(pass.team as string)).toBe('here');
  });

  it("self check-in: the holder scans the desk screen's code, good for half a minute", async () => {
    await eventDay();
    await expect(t.as(TEACHER, `select public.event_desk_key($1)`, [comp])).rejects.toThrow(
      /check-in desk/
    );
    const { k } = await one(
      t.as<{ k: string }>(JUDGE, `select public.event_desk_key($1) as k`, [comp])
    );
    const [nuts] = (await mine(TEACHER)).filter((p) => p.team_name === 'Nuts') as [Pass];
    await expect(
      t.as(TEACHER, `select public.self_check_in($1, $2)`, [
        nuts.pass,
        deskCode(k, Date.now() - 120_000)
      ])
    ).rejects.toThrow(/desk screen again/);
    await expect(
      t.as(STRANGER, `select public.self_check_in($1, $2)`, [nuts.pass, deskCode(k)])
    ).rejects.toThrow(/your pass/);
    const r = await one(
      t.as<{ r: { flagged: boolean } }>(TEACHER, `select public.self_check_in($1, $2) as r`, [
        nuts.pass,
        deskCode(k)
      ])
    );
    expect(r.r.flagged).toBe(false);
    expect(await checkedIn(nuts.team as string)).toBe('here');
    const [staff] = (await mine(JUDGE)).filter((p) => p.kind === 'staff') as [Pass];
    await t.as(JUDGE, `select public.self_check_in($1, $2)`, [staff.pass, deskCode(k)]);
    const [n] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.event_pass_scans where method = 'self'`
    );
    expect(n?.n).toBe(2);
  });

  it('the pass unlocks roles for the day; scanning out locks them again (EV-36)', async () => {
    await eventDay();
    // Each inspection changes the answers, so it is checked again.
    let n = 0;
    const inspect = () =>
      t.as(JUDGE, `select public.inspect_robot($1, 'fix', $2::jsonb, 'Fix the wheel')`, [
        teams['Bolts'],
        JSON.stringify({ size: n++ % 2 === 0 })
      ]);
    await inspect(); // off by default
    await expect(t.as(JUDGE, `select public.set_passes_unlock($1, true)`, [comp])).rejects.toThrow(
      /organiser/
    );
    await t.as(LEAD, `select public.set_passes_unlock($1, true)`, [comp]);
    await expect(inspect()).rejects.toThrow(/training for this role/);
    expect(
      (await one(t.as<{ s: unknown }>(JUDGE, `select public.my_pass_state($1) as s`, [comp]))).s
    ).toEqual({ unlock: true, here: false });
    // The desk (scorekeeper) still works, and checks the judge in.
    const staff = (await mine(JUDGE)).find((p) => p.kind === 'staff') as Pass;
    const at = new Date().toISOString();
    await send([{ code: code(staff), at, direction: 'in' }]);
    await inspect();
    expect(
      (await one(t.as<{ s: unknown }>(JUDGE, `select public.my_pass_state($1) as s`, [comp]))).s
    ).toEqual({ unlock: true, here: true });
    await send([
      { code: code(staff), at: new Date(Date.now() + 1000).toISOString(), direction: 'out' }
    ]);
    await expect(inspect()).rejects.toThrow(/training for this role/);
  });

  it('live attendance for the organiser, and arrivals counted for impact (EV-38)', async () => {
    await eventDay();
    const k = await keys();
    const at = new Date().toISOString();
    const bolts = k.find((p) => p.team_name === 'Bolts') as Pass;
    const staff = k.find((p) => p.kind === 'staff') as Pass;
    await send([
      { code: code(bolts), at, direction: 'in', present: bolts.members?.map((x) => x.id) },
      { code: code(staff), at, direction: 'in' },
      { code: printed(bolts), at, direction: 'in' }
    ]);
    await expect(t.as(JUDGE, `select public.event_attendance($1)`, [comp])).rejects.toThrow(
      /organiser/
    );
    const { a } = await one(
      t.as<{
        a: {
          groups: {
            group: string;
            passes: number;
            here: number;
            arrived: number;
            not_yet: number;
          }[];
          hours: { n: number }[];
          flagged: number;
        };
      }>(LEAD, `select public.event_attendance($1) as a`, [comp])
    );
    expect(a.groups).toEqual([
      { group: 'judge', passes: 1, here: 1, arrived: 1, not_yet: 0 },
      { group: 'team', passes: 3, here: 1, arrived: 1, not_yet: 2 }
    ]);
    expect(a.hours.reduce((n, h) => n + h.n, 0)).toBe(2);
    expect(a.flagged).toBe(1);
    const cells = await t.owner<{ item: string; kind: string; value: string }>(
      `select item, kind, value::text from public.stats_daily where measure = 'event_arrivals'
        order by item`
    );
    expect(cells).toEqual([
      { item: 'staff', kind: 'scan', value: '1' },
      { item: 'team', kind: 'scan', value: '1' }
    ]);
  });
});
