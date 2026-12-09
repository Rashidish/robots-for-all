// Newsletter NL-d3 (migration 0142): an approved issue goes on WhatsApp to active WhatsApp
// subscribers who confirmed before it came out, within the WhatsApp channel's monthly cap, only
// while the legal switch and the channel are on; email and WhatsApp caps are counted apart.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });
type Due = { issue: string; subscriber: string; phone: string; month: string; title: string };
const due = (limit = 50) =>
  t.service<Due>(`select * from public.newsletter_whatsapp_send_due($1)`, [limit]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.owner(
    `insert into public.newsletter_subscribers (channel, phone, sections, language, status,
       wording_version, confirmed_at)
     values ('whatsapp', '+27821234567', '{parents}', 'zu', 'active', '0.1', now() - interval '1 day'),
            ('whatsapp', '+27827654321', '{parents}', 'en', 'pending', '0.1', null)`
  );
  await t.owner(
    `insert into public.newsletter_subscribers (email, sections, language, status, wording_version,
       confirmed_at) values ('t@example.org', '{teachers}', 'en', 'active', '0.1', now() - interval '1 day')`
  );
});

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
};
const channelOn = (channel: string, cap = 1000) =>
  t.owner(
    `update public.channel_settings set enabled = true, month_messages = $2 where channel = $1`,
    [channel, cap]
  );
const publish = async () => {
  const [row] = await t.as<{ id: string }>(
    COMMS,
    `select public.newsletter_issue_save(null, '2026-12', 0, 'zu', $1::jsonb, $2::jsonb) as id`,
    [ed('Izindaba zikaDisemba'), ed('Okwakho')]
  );
  const id = row?.id ?? '';
  await t.as(
    COMMS,
    `select public.newsletter_issue_save($1, '2026-12', 0, 'en', $2::jsonb, $3::jsonb)`,
    [id, ed('December news'), ed('For you')]
  );
  await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
  return id;
};

describe('issues on WhatsApp (NL-d3)', () => {
  it('waits for the switch and the channel, then goes to confirmed WhatsApp subscribers', async () => {
    const id = await publish();
    expect(await due()).toEqual([]);
    await switchOn();
    expect(await due()).toEqual([]);
    await channelOn('whatsapp');
    const rows = await due();
    expect(rows.map((r) => [r.phone, r.month, r.title])).toEqual([
      ['+27821234567', '2026-12', 'Izindaba zikaDisemba']
    ]);
    await t.service(`select public.newsletter_sent($1, $2, true)`, [id, rows[0]?.subscriber]);
    expect(await due()).toEqual([]);
  });

  it('keeps to the WhatsApp cap, apart from the email cap', async () => {
    await switchOn();
    await channelOn('whatsapp', 1);
    await channelOn('email', 1000);
    const id = await publish();
    const [sub] = await due();
    await t.service(`select public.newsletter_sent($1, $2, true)`, [id, sub?.subscriber]);
    const [m] = await t.owner<{ e: number; w: number }>(
      `select public.newsletter_month_sent() as e, public.newsletter_month_sent_whatsapp() as w`
    );
    expect(m).toEqual({ e: 0, w: 1 });
    await t.owner(
      `insert into public.newsletter_subscribers (channel, phone, sections, language, status,
         wording_version, confirmed_at)
       values ('whatsapp', '+27831112222', '{parents}', 'en', 'active', '0.1', now() - interval '1 day')`
    );
    expect(await due()).toEqual([]);
  });

  it('removes a number refused three times, keeping nothing about it', async () => {
    await switchOn();
    await channelOn('whatsapp');
    const id = await publish();
    const [sub] = await due();
    await t.owner(
      `update public.newsletter_subscribers set bounces = 2 where channel = 'whatsapp'`
    );
    await t.service(`select public.newsletter_sent($1, $2, false)`, [id, sub?.subscriber]);
    const left = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.newsletter_subscribers where phone = '+27821234567'`
    );
    expect(left[0]?.n).toBe(0);
    const kept = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.newsletter_suppressed`
    );
    expect(kept[0]?.n).toBe(0);
  });
});
