// Newsletter NL-e4 (migration 0382): the short WhatsApp version (three headlines with the issue)
// and single alerts on WhatsApp, never to partners and funders only, counted in the WhatsApp cap.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
  await t.owner(
    `update public.channel_settings set enabled = true, month_messages = 2 where channel = 'whatsapp'`
  );
  await t.owner(
    `insert into public.newsletter_subscribers (channel, phone, sections, alerts, language, status,
       wording_version, confirmed_at)
     values ('whatsapp', '+27820000001', '{parents}', true, 'en', 'active', '0.1', now() - interval '1 day'),
            ('whatsapp', '+27820000002', '{partners}', true, 'en', 'active', '0.1', now() - interval '1 day')`
  );
});

describe('the short WhatsApp version and WhatsApp alerts (NL-15)', () => {
  it('carries three headlines, sends alerts to Alerts subscribers and keeps to the cap', async () => {
    const adult = JSON.stringify({
      title: 'December news',
      blocks: [
        { type: 'headline', text: 'Rhino Patrol  final' },
        { type: 'text', text: 'Words.' },
        {
          type: 'items',
          items: [
            { title: 'New lessons', text: 'Six.' },
            { title: 'Holiday kits', text: 'Cheap.' },
            { title: 'Fourth', text: 'No.' }
          ]
        }
      ]
    });
    const [row] = await t.as<{ id: string }>(
      COMMS,
      `select public.newsletter_issue_save(null, '2026-12', 0, 'en', $1::jsonb, $2::jsonb) as id`,
      [adult, JSON.stringify({ title: 'For you', blocks: [] })]
    );
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [row?.id]);
    const issue = await t.service<{ phone: string; headlines: string }>(
      `select phone, headlines from public.newsletter_whatsapp_send_due(10)`
    );
    expect(issue).toEqual([
      { phone: '+27820000001', headlines: 'Rhino Patrol final · New lessons · Holiday kits' }
    ]);

    const [a] = await t.as<{ id: string }>(
      COMMS,
      `select public.newsletter_alert_save(null, 'Entries close Friday', 'The challenge closes.',
         '/competitions/', current_date + 3) id`
    );
    await t.as(OWNER, `select public.newsletter_alert_approve($1)`, [a?.id]);
    const alerts = await t.service<{ phone: string; subscriber: string; title: string }>(
      `select * from public.newsletter_alert_whatsapp_due(10)`
    );
    expect(alerts.map((x) => [x.phone, x.title])).toEqual([
      ['+27820000001', 'Entries close Friday']
    ]);
    // A refusal for good is counted; the third removes the number.
    for (let i = 0; i < 1; i++)
      await t.service(`select public.newsletter_alert_sent($1, $2, false)`, [
        a?.id,
        alerts[0]?.subscriber
      ]);
    const [b] = await t.owner<{ bounces: number }>(
      `select bounces from public.newsletter_subscribers where id = $1`,
      [alerts[0]?.subscriber]
    );
    expect(b?.bounces).toBe(1);
    expect(await t.service(`select * from public.newsletter_alert_whatsapp_due(10)`)).toEqual([]);
    // Cap of 2: one alert counted, one issue message left.
    expect(await t.service(`select * from public.newsletter_whatsapp_send_due(10)`)).toHaveLength(
      1
    );
  });
});
