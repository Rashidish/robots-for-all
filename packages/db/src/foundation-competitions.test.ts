// Foundations FO-i (migration 0177; docs/specs/foundations.md FO-38 to FO-42): competitions and
// events for a foundation's own centres and classes, the licence switches, branding and figures.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
let t: TestDb;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const save = (o: { format?: string; entry?: string; visibility?: string } = {}) =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Centre Cup', 'Centre against centre.',
         $2::public.competition_format, $3, array['4-6'], $4::timestamptz, $5::timestamptz, 1, 3,
         $6, $7::public.competition_visibility) as id`,
      [
        org,
        o.format ?? 'sim_challenge',
        (o.format ?? 'sim_challenge') === 'sim_challenge' ? 'rhino-patrol' : null,
        inDays(-1),
        inDays(10),
        o.entry ?? 'own',
        o.visibility ?? 'entrants'
      ]
    )
  ).then((r) => r.id);
const switches = (competitions: boolean, events: string, fee: number | null = null) =>
  t.as(ROOT, `select public.set_foundation_event_switches($1, $2, $3, $4, 'Licence clause 7')`, [
    org,
    competitions,
    events,
    fee
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(LEAD, `select public.touch_adult()`);
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  org = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
           null, 'NPO-987-654', true) as id`
      )
    )
  ).id;
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, current_date, '1.0', current_date, null)`,
    [org]
  );
});

describe('foundation competitions and events (FO-38, FO-39)', () => {
  it('need the competitions licence switch, and take entries from its own members only', async () => {
    await expect(save()).rejects.toThrow(/licence doesn't include competitions/);
    await switches(true, 'off');
    const id = await save();
    expect(id).toBeTruthy();
    await expect(save({ entry: 'open', visibility: 'public' })).rejects.toThrow(
      /own centres and classes/
    );
    // It chooses who sees the leaderboard, as schools and clubs do.
    await save({ visibility: 'public' });
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'foundation.event_switches'`
    );
    expect(audit).toHaveLength(1);
  });

  it('run events from a published template without registering as an organiser', async () => {
    await switches(true, 'off');
    const id = await save({ format: 'robot_timed' });
    await t.owner(`insert into public.event_templates (id, version, format) values
      ('league-run', 1, 'robot_timed')`);
    await expect(
      t.as(LEAD, `select public.set_competition_template($1, 'league-run', 1)`, [id])
    ).rejects.toThrow(/doesn't include events/);
    await switches(true, 'members_only');
    await t.as(LEAD, `select public.set_competition_template($1, 'league-run', 1)`, [id]);
    await expect(
      t.owner(`update public.competitions set entry = 'open' where id = $1`, [id])
    ).rejects.toThrow(/own centres and classes/);
    await switches(true, 'open', 500);
    await t.owner(`update public.competitions set entry = 'open' where id = $1`, [id]);
    const [row] = await t.as<{ events: string; open_event_fee_zar: number }>(
      ROOT,
      `select events, open_event_fee_zar from public.foundation_event_switches_for_back_office()`
    );
    expect(row).toEqual({ events: 'open', open_event_fee_zar: 500 });
  });

  it('keep each event within the ring-fence level the licence allows (EV-64)', async () => {
    await switches(true, 'members_only');
    const id = await save({ format: 'robot_timed' });
    await t.owner(`insert into public.event_templates (id, version, format) values
      ('league-run', 1, 'robot_timed')`);
    await t.as(LEAD, `select public.set_competition_template($1, 'league-run', 1)`, [id]);
    const set = (sql: string) =>
      t.owner(`update public.competitions set ${sql} where id = $1`, [id]);
    await expect(set(`visibility = 'public'`)).rejects.toThrow(/open events with a public page/);
    await expect(set(`visibility = 'invited'`)).rejects.toThrow(/invite-only events/);
    await expect(set(`entry = 'invited'`)).rejects.toThrow(/own centres and classes/);

    await switches(true, 'invite_only');
    await set(`entry = 'invited', visibility = 'invited'`);
    await expect(set(`visibility = 'public'`)).rejects.toThrow(/open events with a public page/);
    const levels = await one(
      t.as<{ l: { highest: string; events: { id: string; level: string }[] } }>(
        LEAD,
        `select public.foundation_event_levels($1) as l`,
        [org]
      )
    );
    expect(levels.l).toEqual({
      highest: 'invite_only',
      events: [{ id, name: 'Centre Cup', level: 'invite_only' }]
    });

    await switches(true, 'open', 500);
    await set(`entry = 'open', visibility = 'public'`);
  });

  it('take guest teams only at invite-only or open events (EV-67)', async () => {
    await switches(true, 'open', 500);
    const id = await save({ format: 'robot_timed' });
    await t.owner(`insert into public.event_templates (id, version, format) values
      ('league-run', 1, 'robot_timed')`);
    await t.as(LEAD, `select public.set_competition_template($1, 'league-run', 1)`, [id]);
    const guests = `event_settings = '{"registration": {"guest_teams": true}}'`;
    await expect(
      t.owner(`update public.competitions set ${guests} where id = $1`, [id])
    ).rejects.toThrow(/members-only event takes no guest teams/);
    await t.owner(
      `update public.competitions set entry = 'invited', visibility = 'invited', ${guests}
        where id = $1`,
      [id]
    );
    await expect(
      t.owner(
        `update public.competitions set entry = 'own', visibility = 'entrants' where id = $1`,
        [id]
      )
    ).rejects.toThrow(/members-only event takes no guest teams/);
  });

  it('are read-only to staff once the agreement ends, and listed for the owner (EV-68)', async () => {
    await switches(true, 'members_only');
    const id = await save({ format: 'robot_timed' });
    await t.owner(`insert into public.event_templates (id, version, format) values
      ('league-run', 1, 'robot_timed')`);
    await t.as(
      ROOT,
      `select public.set_foundation_events_on_end($1, 'refund', 'Licence clause 9')`,
      [org]
    );
    await t.owner(
      `update public.foundation_licences set starts_on = current_date - 60,
         ends_on = current_date - 1 where organisation_id = $1`,
      [org]
    );
    await expect(
      t.as(LEAD, `select public.set_competition_template($1, 'league-run', 1)`, [id])
    ).rejects.toThrow(/agreement has ended: its events are read-only/);
    const rows = await t.as<{ competition_id: string; events_on_end: string; paid_orders: number }>(
      ROOT,
      `select competition_id, events_on_end, paid_orders
         from public.foundation_events_at_end_for_back_office()`
    );
    expect(rows).toEqual([{ competition_id: id, events_on_end: 'refund', paid_orders: 0 }]);
    await expect(
      t.as(LEAD, `select * from public.foundation_events_at_end_for_back_office()`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ROOT, `select public.set_foundation_events_on_end($1, 'keep', 'Licence clause 9')`, [
        org
      ])
    ).rejects.toThrow(/refunded or handed over/);
  });

  it('stop with the foundations legal switch and the organiser_foundation switch', async () => {
    await switches(true, 'off');
    await t.as(
      ROOT,
      `select public.set_competition_switch('organiser_foundation', false,
      'Pausing foundations for now')`
    );
    await expect(save()).rejects.toThrow(/organiser_foundation/);
    await t.as(
      ROOT,
      `select public.set_competition_switch('organiser_foundation', true,
      'Foundations back on now')`
    );
    await t.as(ROOT, `select public.set_legal_switch('foundations', false)`);
    await expect(save()).rejects.toThrow(/foundation workspaces are not switched on/);
  });

  it('carry the foundation branding and show in its performance report (FO-40, FO-41)', async () => {
    await switches(true, 'off');
    await t.as(LEAD, `select public.set_foundation_branding($1, null, '#005a70', null)`, [org]);
    const id = await save();
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [id]);
    const brand = await one(
      t.as<{ b: { colour: string; on: string[]; can_edit: boolean } }>(
        LEAD,
        `select public.competition_branding_of($1) as b`,
        [id]
      )
    );
    expect(brand.b.colour).toBe('#005a70');
    expect(brand.b.on).toContain('certificates');
    expect(brand.b.can_edit).toBe(false);
    const report = await one(
      t.as<{ r: { competitions: Record<string, number | null> } }>(
        LEAD,
        `select public.foundation_performance($1, current_date - 7, current_date) as r`,
        [org]
      )
    );
    expect(report.r.competitions).toEqual({
      competitions: 1,
      events: 0,
      entrants: 0,
      certificates: 0
    });
    const measures = await one(
      t.as<{ m: string[] }>(LEAD, `select public.foundation_report_measures() as m`)
    );
    expect(measures.m).toContain('competition_entrants');
  });
});
