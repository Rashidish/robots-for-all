// Newsletter NL-e2 (migration 0382): the partners and funders edition, the STEM Brief. Saved in
// the same editor (saving puts the issue back to draft for the two-person approval), emailed to
// partners subscribers instead of the adult edition, never on WhatsApp to partners only, and given
// to the archive as "brief" for the flipbook.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });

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
    `update public.channel_settings set enabled = true, month_messages = 1000
      where channel in ('email', 'whatsapp')`
  );
});

const sub = (channel: string, contact: string, sections: string) =>
  t.owner(
    `insert into public.newsletter_subscribers (channel, ${channel === 'email' ? 'email' : 'phone'},
       sections, language, status, wording_version, confirmed_at)
     values ($1, $2, $3::public.newsletter_section[], 'en', 'active', '0.1', now() - interval '1 day')`,
    [channel, contact, sections]
  );

describe('the STEM Brief, partners and funders edition (NL-16)', () => {
  it('is saved by writers, approved by someone else, emailed to partners only', async () => {
    const [row] = await t.as<{ id: string }>(
      COMMS,
      `select public.newsletter_issue_save(null, '2026-12', 0, 'en', $1::jsonb, $2::jsonb) as id`,
      [ed('December news'), ed('For you')]
    );
    const id = row?.id ?? '';
    await expect(
      t.as(ROOT, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [id, ed('x')])
    ).resolves.toBeDefined();
    await t.as(COMMS, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [
      id,
      ed('STEM Brief: December 2026')
    ]);
    // A sponsor line needs the sponsor slot on.
    await expect(
      t.as(COMMS, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [
        id,
        JSON.stringify({ title: 'B', blocks: [{ type: 'sponsor', text: 'Thanks' }] })
      ])
    ).rejects.toThrow(/sponsor slot/);
    const [read] = await t.as<{ partners: Record<string, { title: string }> }>(
      COMMS,
      `select partners from public.newsletter_partners_read() where id = $1`,
      [id]
    );
    expect(read?.partners['en']?.title).toBe('STEM Brief: December 2026');
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);

    await sub('email', 'teacher@example.org', '{teachers}');
    await sub('email', 'funder@example.org', '{partners}');
    await sub('whatsapp', '+27820000001', '{partners}');
    await sub('whatsapp', '+27820000002', '{parents,partners}');
    const mail = await t.service<{ email: string; edition: { title: string } }>(
      `select email, edition from public.newsletter_send_due(10) order by email`
    );
    expect(mail.map((m) => [m.email, m.edition.title])).toEqual([
      ['funder@example.org', 'STEM Brief: December 2026'],
      ['teacher@example.org', 'December news']
    ]);
    const wa = await t.service<{ phone: string }>(
      `select phone from public.newsletter_whatsapp_send_due(10)`
    );
    expect(wa.map((w) => w.phone)).toEqual(['+27820000002']);
    const [arc] = await t.anon<{ a: { issues: { title: string; brief: { title: string } }[] } }>(
      `select public.newsletter_archive('2026-12', 'en') as a`
    );
    expect(arc?.a.issues[0]?.title).toBe('December news');
    expect(arc?.a.issues[0]?.brief.title).toBe('STEM Brief: December 2026');
    // Saving it again puts the issue back to draft; an empty title removes it.
    await t.as(COMMS, `select public.newsletter_partners_save($1, 'en', null)`, [id]);
    const [after] = await t.owner<{ status: string; partners: object }>(
      `select status, partners from public.newsletter_issues where id = $1`,
      [id]
    );
    expect(after).toEqual({ status: 'draft', partners: {} });
    await expect(
      t.anon(`select public.newsletter_partners_save($1, 'en', null)`, [id])
    ).rejects.toThrow();
  });
});
