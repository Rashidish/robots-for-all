// The Build TB-k3 (migration 0334): single alerts by email. Written by one person, approved by
// another, at most two a month; sent once to confirmed subscribers who ticked Alerts, never after
// the deadline; Stop alerts keeps the monthly issue, or unsubscribes someone with alerts only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const PARENT = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

const on = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.2 signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
  await t.owner(
    `update public.channel_settings set enabled = true, month_messages = 1000 where channel = 'email'`
  );
};
const subscriber = (email: string, monthly: boolean, alerts: boolean) =>
  t.owner(
    `insert into public.newsletter_subscribers (email, sections, monthly, alerts, language, status,
       wording_version, confirmed_at)
     values ($1, case when $2 then '{teachers}'::public.newsletter_section[] else '{}' end, $2, $3,
             'en', 'active', '0.2', now() - interval '1 day')`,
    [email, monthly, alerts]
  );
const write = async (
  who: string,
  deadline = 'current_date + 7',
  title = 'Entries close Friday'
) => {
  const [row] = await t.as<{ id: string }>(
    who,
    `select public.newsletter_alert_save(null, $1, 'Enter Rhino Patrol before Friday at 17:00.',
       '/competitions/', ${deadline}) as id`,
    [title]
  );
  return row?.id ?? '';
};
const due = () =>
  t.service<{ alert: string; subscriber: string; email: string }>(
    `select alert, subscriber, email from public.newsletter_alert_send_due(50)`
  );

describe('single alerts (TB-k3)', () => {
  it('needs the owner or communications, a deadline ahead and a second person to approve', async () => {
    await expect(write(PARENT)).rejects.toThrow(/owner or communications/);
    await expect(write(COMMS, 'current_date - 1')).rejects.toThrow(/deadline/);
    const id = await write(COMMS);
    await expect(t.as(COMMS, `select public.newsletter_alert_approve($1)`, [id])).rejects.toThrow(
      /someone else/
    );
    await t.as(OWNER, `select public.newsletter_alert_approve($1)`, [id]);
    await expect(
      t.as(
        COMMS,
        `select public.newsletter_alert_save($1, 'x title', 'A changed body here.', null, current_date + 3)`,
        [id]
      )
    ).rejects.toThrow(/only a draft/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'newsletter.alert%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'newsletter.alert_save',
      'newsletter.alert_approve'
    ]);
  });

  it('allows two approved a month, no more', async () => {
    for (const n of [1, 2]) {
      const id = await write(COMMS, 'current_date + 7', `Alert number ${n}`);
      await t.as(OWNER, `select public.newsletter_alert_approve($1)`, [id]);
    }
    const third = await write(COMMS, 'current_date + 7', 'Alert number 3');
    await expect(
      t.as(OWNER, `select public.newsletter_alert_approve($1)`, [third])
    ).rejects.toThrow(/two alerts/);
    await t.as(COMMS, `select public.newsletter_alert_delete($1)`, [third]);
    expect(await t.as(COMMS, `select status from public.newsletter_alert_list()`)).toHaveLength(2);
  });

  it('goes once to subscribers who ticked Alerts, only while the switch and email are on', async () => {
    await subscriber('both@example.org', true, true);
    await subscriber('monthly@example.org', true, false);
    await subscriber('alerts@example.org', false, true);
    const id = await write(COMMS);
    await t.as(OWNER, `select public.newsletter_alert_approve($1)`, [id]);
    expect(await due()).toEqual([]);
    await on();
    const rows = await due();
    expect(rows.map((r) => r.email).sort()).toEqual(['alerts@example.org', 'both@example.org']);
    for (const r of rows)
      await t.service(`select public.newsletter_alert_sent($1, $2, true)`, [r.alert, r.subscriber]);
    expect(await due()).toEqual([]);
    // A deadline that has passed sends nothing more.
    await subscriber('late@example.org', false, true);
    await t.owner(
      `update public.newsletter_subscribers set confirmed_at = now() - interval '2 days'`
    );
    await t.owner(`update public.newsletter_alerts set deadline = current_date - 1`);
    expect(await due()).toEqual([]);
    await expect(t.anon(`select * from public.newsletter_alert_send_due(5)`)).rejects.toThrow();
  });

  it('Stop alerts keeps the monthly issue, or unsubscribes someone with alerts only', async () => {
    await subscriber('both@example.org', true, true);
    await subscriber('alerts@example.org', false, true);
    const tokens = await t.owner<{ email: string; unsubscribe_token: string }>(
      `select email, unsubscribe_token from public.newsletter_subscribers order by email`
    );
    for (const r of tokens)
      expect(
        await t.anon(`select public.newsletter_stop_alerts($1) as ok`, [r.unsubscribe_token])
      ).toEqual([{ ok: true }]);
    expect(
      await t.owner(`select email, monthly, alerts from public.newsletter_subscribers`)
    ).toEqual([{ email: 'both@example.org', monthly: true, alerts: false }]);
    expect(await t.owner(`select reason from public.newsletter_suppressed`)).toEqual([
      { reason: 'unsubscribed' }
    ]);
    expect(await t.anon(`select public.newsletter_stop_alerts('nope') as ok`)).toEqual([
      { ok: false }
    ]);
  });
});
