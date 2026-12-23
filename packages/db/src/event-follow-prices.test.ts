// Event builder EV-FO-b3a and b3b (migration 0387; EV-71, EV-47): an event service priced per
// kind of organiser and per organisation (the organisation's price first, then its kind's, then
// the list), and follower counts in impact reporting.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const FAN = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let other: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

interface Quote {
  priced: boolean;
  lines: { id: string; basis: string; unit_cents: number | null; cents: number }[];
  total_cents: number;
}
const quoteOf = async (c: string, items: string[], tickets = 0) =>
  (
    await one(
      t.as<{ q: Quote }>(LEAD, `select public.event_services_quote($1, $2::jsonb) as q`, [
        c,
        JSON.stringify({ items, tickets })
      ])
    )
  ).q;
const setPrice = (
  organiser: string | null,
  orgId: string | null,
  basis: string | null,
  cents: number | null,
  who = ROOT
) =>
  t.as(who, `select public.set_event_service_price('follow', $1, $2, $3, $4)`, [
    organiser,
    orgId,
    basis,
    cents
  ]);

const makeOrg = async (name: string) =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province, verified_at, verified_route)
         values ('organiser', $1, 'Gauteng', now(), 'official_email') returning id`,
        [name]
      )
    )
  ).id;
const makeEvent = async (o: string, code: string) =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility)
         values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
           now() + interval '9 days', $2, 'draft', 'public') returning id`,
        [o, code]
      )
    )
  ).id;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [FAN]: 'fan@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, FAN, STRANGER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'guest_teams'`
  );
  org = await makeOrg('Robot League SA');
  other = await makeOrg('Bot Builders');
  comp = await makeEvent(org, 'BCDFGHJK');
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [other, LEAD]
  );
  await t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );
});

describe('event service prices per kind of organiser and per organisation (EV-FO-b3b)', () => {
  it('uses the organisation price, then the kind, then the list', async () => {
    const otherComp = await makeEvent(other, 'BCDFGHJM');
    // The list: follow is free.
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(0);

    await t.as(ROOT, `select public.set_event_service('follow', true, 'per_event', 10000)`);
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(10000);

    // Organisers as a kind pay R50.
    await setPrice('organiser', null, 'per_event', 5000);
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(5000);
    expect((await quoteOf(otherComp, ['follow'])).total_cents).toBe(5000);

    // Robot League SA follows free, per ticket for Bot Builders.
    await setPrice(null, org, 'free', null);
    await setPrice(null, other, 'per_ticket', 200);
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(0);
    const q = await quoteOf(otherComp, ['follow'], 30);
    expect(q.lines[0]).toMatchObject({ basis: 'per_ticket', unit_cents: 200, cents: 6000 });

    // The organiser's menu shows the same price and where it comes from.
    const menu = await one(
      t.as<{ m: { items: { id: string; basis: string; price_from: string }[] } }>(
        LEAD,
        `select public.event_services_menu($1) as m`,
        [comp]
      )
    );
    expect(menu.m.items.find((i) => i.id === 'follow')).toMatchObject({
      basis: 'free',
      price_from: 'organisation'
    });

    // Removing the organisation's price brings back the kind's.
    await setPrice(null, org, null, null);
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(5000);
    await setPrice('organiser', null, null, null);
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(10000);
  });

  it('is set by the owner only, for one kind or one organisation, and audited', async () => {
    await expect(setPrice('organiser', null, 'per_event', 5000, STRANGER)).rejects.toThrow(
      /owner|42501|permission/
    );
    await expect(setPrice('organiser', org, 'per_event', 5000)).rejects.toThrow(
      /kind of organiser or an organisation/
    );
    await expect(setPrice(null, null, 'per_event', 5000)).rejects.toThrow(/kind of organiser/);
    await expect(setPrice('organiser', null, 'per_event', null)).rejects.toThrow(/give a price/);
    await expect(setPrice('organiser', null, 'monthly', 100)).rejects.toThrow(/priced free/);
    await setPrice('school', null, 'free', null);
    await setPrice('school', null, 'per_event', 1000);
    const board = await one(
      t.as<{ b: { prices: unknown[]; organisations: { name: string }[] } }>(
        ROOT,
        `select public.event_service_prices_back_office() as b`
      )
    );
    expect(board.b.prices).toEqual([
      expect.objectContaining({ service: 'follow', organiser: 'school', price_cents: 1000 })
    ]);
    expect(board.b.organisations.map((o) => o.name)).toEqual(['Robot League SA']);
    await expect(
      t.as(STRANGER, `select public.event_service_prices_back_office()`)
    ).rejects.toThrow(/owner or a competition manager/);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'events.service_price_for'`
    );
    expect(audit[0]?.n).toBe(2);
  });

  it('never prices our own events, and a licence still makes an item free', async () => {
    await setPrice('organiser', null, 'per_event', 5000);
    await t.owner(`update public.competitions set official = true where id = $1`, [comp]);
    await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [LEAD]);
    expect((await quoteOf(comp, ['follow'])).total_cents).toBe(0);
  });
});

describe('follower counts in impact reporting (EV-FO-b3a)', () => {
  it('adds Follow page openings and teams followed to stats_daily, counts only', async () => {
    await t.owner(`insert into public.event_follow_views (competition_id, views) values ($1, 12)`, [
      comp
    ]);
    const team = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, class_id, name, created_by, walk_in)
         values ($1, null, 'Rhino Rangers', $2, true) returning id`,
        [comp, LEAD]
      )
    );
    for (const u of [FAN, STRANGER])
      await t.owner(
        `insert into public.event_team_follows (competition_id, team_id, user_id)
         values ($1, $2, $3)`,
        [comp, team.id, u]
      );
    await t.service(`select public.build_stats()`);
    // Run twice: rebuilt, not added again.
    await t.service(`select public.build_stats()`);
    const rows = await t.owner<{ measure: string; kind: string; value: number; user: unknown }>(
      `select measure, kind, value::int as value, user_type as user from public.stats_daily
        where measure like 'event_%follow%' order by measure`
    );
    expect(rows).toEqual([
      { measure: 'event_follow_views', kind: 'robot_timed', value: 12, user: null },
      { measure: 'event_team_follows', kind: 'robot_timed', value: 2, user: null }
    ]);
  });
});
