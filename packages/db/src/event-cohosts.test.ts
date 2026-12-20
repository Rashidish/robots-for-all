// Co-hosted events (migration 0305; event builder EV-62): the lead host gives a partner a one-time
// code, the partner's organiser joins with it, each host sees only its own teams, and the lead host
// chooses whose branding leads.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const PARTNER = '00000000-0000-4000-8000-000000000012';
const OUTSIDER = '00000000-0000-4000-8000-000000000013';
let t: TestDb;
let comp: string;
let leadOrg: string;
let partnerOrg: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

const org = async (kind: string, name: string, admin: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ($1, $2, 'Gauteng', now(), 'official_email') returning id`,
      [kind, name]
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [id, admin]
  );
  return id;
};
const team = async (o: string, klassCode: string, token: string, name: string) => {
  const { id: klass } = await one(
    t.owner<{ id: string }>(
      `insert into public.classes (organisation_id, name, grade_band, class_code, enrol_token)
       values ($1, 'Grade 6A', '5-6', $2, repeat($3, 32)) returning id`,
      [o, klassCode, token]
    )
  );
  await t.owner(
    `insert into public.competition_teams (competition_id, class_id, name) values ($1, $2, $3)`,
    [comp, klass, name]
  );
};
const invite = async () =>
  (await one(t.as<{ c: string }>(LEAD, `select public.invite_cohost($1) as c`, [comp]))).c;
interface Report {
  organisation: string;
  teams: { name: string; members: number; entries: number }[];
}
const report = async (who: string, o: string) =>
  (await one(t.as<{ r: Report }>(who, `select public.cohost_report($1, $2) as r`, [comp, o]))).r;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [PARTNER]: 'partner@example.org',
    [OUTSIDER]: 'outsider@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, PARTNER, OUTSIDER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'guest_teams'`
  );
  leadOrg = await org('club', 'Hillside Primary', LEAD);
  partnerOrg = await org('club', 'Bolt Club', PARTNER);
  await org('club', 'Other Club', OUTSIDER);
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [leadOrg]
    )
  ));
  await team(leadOrg, 'BCDFGH', 'a', 'Hillside Hawks');
  await team(partnerOrg, 'BCDFGJ', 'b', 'Bolt Bots');
});

describe('event co-hosts', () => {
  it('joins with a one-time code and shows each host only its own teams', async () => {
    const code = await invite();
    await expect(t.as(OUTSIDER, `select public.invite_cohost($1)`, [comp])).rejects.toThrow(
      /organiser/
    );
    await expect(
      t.as(PARTNER, `select public.join_as_cohost($1, $2)`, [code, leadOrg])
    ).rejects.toThrow(/only an organiser/);
    await t.as(PARTNER, `select public.join_as_cohost($1, $2)`, [code.toLowerCase(), partnerOrg]);
    // The code is used up.
    await expect(
      t.as(
        OUTSIDER,
        `select public.join_as_cohost($1, (select id from public.organisations where name = 'Other Club'))`,
        [code]
      )
    ).rejects.toThrow(/no such co-host code/);

    const mine = (
      await one(
        t.as<{ e: { id: string; lead: string }[] }>(
          PARTNER,
          `select public.my_cohosted_events() as e`
        )
      )
    ).e;
    expect(mine).toMatchObject([{ id: comp, lead: 'Hillside Primary' }]);
    expect((await report(PARTNER, partnerOrg)).teams.map((x) => x.name)).toEqual(['Bolt Bots']);
    expect((await report(LEAD, leadOrg)).teams.map((x) => x.name)).toEqual(['Hillside Hawks']);
    await expect(report(PARTNER, leadOrg)).rejects.toThrow(/only its own/);
    await expect(report(LEAD, partnerOrg)).rejects.toThrow(/only its own/);

    const hosts = (
      await one(
        t.anon<{ h: { lead: string; cohosts: string[] } }>(`select public.event_hosts($1) as h`, [
          comp
        ])
      )
    ).h;
    expect(hosts).toEqual({ lead: 'Hillside Primary', cohosts: ['Bolt Club'] });
    const view = (
      await one(
        t.as<{ v: { can_edit: boolean; cohosts: { code: string | null }[] } | null }>(
          PARTNER,
          `select public.event_cohosts($1) as v`,
          [comp]
        )
      )
    ).v;
    expect(view?.can_edit).toBe(false);
    expect(
      (await one(t.as<{ v: unknown }>(OUTSIDER, `select public.event_cohosts($1) as v`, [comp]))).v
    ).toBeNull();
  });

  it('lets the lead host choose whose branding leads, and clears it when the co-host leaves', async () => {
    await expect(
      t.as(LEAD, `select public.join_as_cohost($1, $2)`, [await invite(), leadOrg])
    ).rejects.toThrow(/already a host/);
    const code = await invite();
    await expect(
      t.as(LEAD, `select public.set_brand_lead($1, $2)`, [comp, partnerOrg])
    ).rejects.toThrow(/co-host/);
    await t.as(PARTNER, `select public.join_as_cohost($1, $2)`, [code, partnerOrg]);
    await t.as(LEAD, `select public.set_brand_lead($1, $2)`, [comp, partnerOrg]);
    const lead = async () =>
      (
        await one(
          t.owner<{ b: string | null }>(
            `select brand_lead as b from public.competitions where id = $1`,
            [comp]
          )
        )
      ).b;
    expect(await lead()).toBe(partnerOrg);
    await t.as(PARTNER, `select public.leave_cohost($1, $2)`, [comp, partnerOrg]);
    expect(await lead()).toBeNull();
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.%cohost%' or action = 'events.brand_lead' order by at`
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'events.cohost_invited',
        'events.cohost_joined',
        'events.brand_lead',
        'events.cohost_left'
      ])
    );
  });

  it('keeps at most five hosts and none on official events', async () => {
    for (let i = 0; i < 5; i++) await invite();
    await expect(invite()).rejects.toThrow(/at most 5/);
    await t.owner(`update public.competitions set official = true where id = $1`, [comp]);
    await expect(t.as(ROOT, `select public.invite_cohost($1)`, [comp])).rejects.toThrow(
      /own event/
    );
  });
});
