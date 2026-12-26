// Funders register FR-31a and newsletter NL-49 (3) (migration 0502): the standard STEM Brief
// invitation, drafted into the Outbox once per card with a business email while `newsletter_invite`
// is on, its fields filled from the card; never sent without a person; no second draft after an
// invite; a "no thanks" reply sets do not contact.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

interface Item {
  id: string;
  status: string;
  recipient: string;
  subject: string;
  body: string;
  organisation_id: string;
  reply_token: string;
}

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });
const signOff = async (key: string) => {
  await t.as(ROOT, `select public.record_legal_signoff($1, $2)`, [key, 'Signed off 2026-12-26']);
  await t.as(ROOT, `select public.set_legal_switch($1, true)`, [key]);
};
const card = async (name: string, tags: string[] = []) => {
  const [o] = await t.as<{ id: string }>(
    FUND,
    `select public.fr_add_card($1, null, 'Found', 'https://news.example.org/a') id`,
    [name]
  );
  const id = o?.id ?? '';
  await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
    id,
    JSON.stringify({ name, website: null, kind: 'corporate_csi', fit_tags: tags })
  ]);
  return id;
};
const keep = (id: string) => t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [id]);
const contact = (org: string, role: string, email: string) =>
  t.as(FUND, `select public.fr_add_contact($1, $2, $3, null)`, [org, role, email]);
const items = () =>
  t.owner<Item>(
    `select id, status, recipient, subject, body, organisation_id, reply_token
       from public.ob_items where kind = 'stem_brief_invite' order by created_at, recipient`
  );
const mailDue = async () =>
  ((await t.service<{ r: unknown[] }>(`select public.ob_mail_due() r`))[0]?.r ?? []) as unknown[];
const state = async (org: string) =>
  (await t.as<{ s: { state: string } }>(FUND, `select public.fr_newsletter($1) s`, [org]))[0]?.s
    .state;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  const [row] = await t.as<{ id: string }>(
    COMMS,
    `select public.newsletter_issue_save(null, '2026-12', 0, 'en', $1::jsonb, $2::jsonb) as id`,
    [ed('News'), ed('For you')]
  );
  await t.as(COMMS, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [
    row?.id,
    ed('STEM Brief')
  ]);
  await t.as(ROOT, `select public.newsletter_issue_publish($1)`, [row?.id]);
});

describe('the standard STEM Brief invitation (FR-31a)', () => {
  it('drafts nothing while the invite switch is off', async () => {
    const id = await card('Acme Mining');
    await keep(id);
    await contact(id, 'CSI office', 'csi@acme.example.org');
    expect(await items()).toEqual([]);
    await expect(t.as(FUND, `select public.fr_invite_draft_all()`)).rejects.toThrow(/switched off/);
  });

  it('drafts it once per card, filled from the card, for a person to send', async () => {
    await signOff('newsletter_subscriptions');
    await signOff('newsletter_invite');
    const id = await card('Acme Mining', ['robotics_kits', 'teacher_training', 'girls_stem']);
    await contact(id, 'Media office', 'media@acme.example.org');
    await contact(id, 'CSI office', 'csi@acme.example.org');
    // Not kept yet: nothing drafted.
    expect(await items()).toEqual([]);
    await keep(id);
    const list = await items();
    expect(list).toHaveLength(1);
    const it0 = list[0] as Item;
    // The first contact by role gets it.
    expect(it0.recipient).toBe('csi@acme.example.org');
    expect(it0.status).toBe('draft');
    expect(it0.organisation_id).toBe(id);
    expect(it0.subject).toBe('Evidence to help your CSI reach further in STEM education');
    expect(it0.body).toContain('Dear Acme Mining team,');
    expect(it0.body).toContain(
      'You can read the latest issue here, with no sign-up needed: ' +
        'https://robotsforall.org.za/stem-brief/2026-12/'
    );
    expect(it0.body).toMatch(
      /subscribe here: https:\/\/robotsforall\.org\.za\/newsletter\/#confirm=[0-9a-f]+/
    );
    expect(it0.body).toContain(
      'Acme Mining supports robotics kits, teacher training and girls in stem in South Africa.'
    );
    expect(it0.body).toContain('The Robots For All team');
    expect(it0.body).toContain('Engineers start with cardboard.');
    expect(it0.body).not.toContain('[');
    // More contacts, saving the card again, the button for all: still one draft.
    await contact(id, 'Grants', 'grants@acme.example.org');
    expect(await t.as<{ n: number }>(FUND, `select public.fr_invite_draft_all() n`)).toEqual([
      { n: 0 }
    ]);
    const [other] = await t.owner<{ id: string }>(
      `select id from public.fr_contacts where email = 'grants@acme.example.org'`
    );
    await expect(t.as(FUND, `select public.fr_invite_newsletter($1)`, [other?.id])).rejects.toThrow(
      /invited already/
    );
    expect(await items()).toHaveLength(1);
    // Never sent on its own, and the retired automatic invitation gives nothing.
    expect(await mailDue()).toEqual([]);
    expect(await t.service(`select * from public.newsletter_invite_due()`)).toEqual([]);
    expect(await t.service(`select * from public.newsletter_confirm_due()`)).toEqual([]);
  });

  it('drafts the cards kept before the switch went on with Draft the invitations', async () => {
    const a = await card('Acme Mining');
    await keep(a);
    await contact(a, 'CSI office', 'csi@acme.example.org');
    const b = await card('Bright Bank');
    await keep(b);
    await contact(b, 'Foundation', 'foundation@bright.example.org');
    const c = await card('No Email Trust');
    await keep(c);
    await signOff('newsletter_subscriptions');
    await signOff('newsletter_invite');
    expect(await t.as<{ n: number }>(FUND, `select public.fr_invite_draft_all() n`)).toEqual([
      { n: 2 }
    ]);
    expect((await items()).map((i) => i.recipient).sort()).toEqual([
      'csi@acme.example.org',
      'foundation@bright.example.org'
    ]);
    expect((await items())[0]?.body).toContain('supports STEM education in South Africa.');
    expect(await t.as<{ n: number }>(FUND, `select public.fr_invite_draft_all() n`)).toEqual([
      { n: 0 }
    ]);
    await expect(t.as(COMMS, `select public.fr_invite_draft_all()`)).rejects.toThrow(/fundraising/);
  });

  it('is invited when a person sends it, never again; discarding frees it for a hand invite', async () => {
    await signOff('newsletter_subscriptions');
    await signOff('newsletter_invite');
    const a = await card('Acme Mining');
    await keep(a);
    await contact(a, 'CSI office', 'csi@acme.example.org');
    const b = await card('Bright Bank');
    await keep(b);
    await contact(b, 'Foundation', 'foundation@bright.example.org');
    const [ia, ib] = (await items()).sort((x, y) => x.recipient.localeCompare(y.recipient));
    // Bright's draft is discarded: no pending subscription, never redrafted on its own.
    await t.as(ROOT, `select public.ob_discard($1)`, [ib?.id]);
    expect(
      await t.owner(`select 1 from public.newsletter_subscribers where organisation_id = $1`, [b])
    ).toEqual([]);
    await contact(b, 'Grants', 'grants@bright.example.org');
    expect((await items()).filter((i) => i.status === 'draft')).toHaveLength(1);
    // A person can still invite by hand.
    const [bc] = await t.owner<{ id: string }>(
      `select id from public.fr_contacts where email = 'foundation@bright.example.org'`
    );
    await t.as(FUND, `select public.fr_invite_newsletter($1)`, [bc?.id]);
    expect((await items()).filter((i) => i.status === 'draft')).toHaveLength(2);
    // Acme's is sent by a person: invited, and the card shows the email.
    await t.as(ROOT, `select public.ob_sending_set(true, null)`);
    await t.as(ROOT, `select public.ob_kind_set($1, $2, 'Robots For All', 20, '{}')`, [
      'stem_brief_invite',
      'brief@robotsforall.org.za'
    ]);
    await t.as(ROOT, `select public.ob_send($1, $2)`, [ia?.id, 'csi@acme.example.org']);
    expect(await state(a)).toBe('invited');
    expect(
      await t.owner(
        `select note from public.fr_activities where organisation_id = $1 and kind = 'email_sent'`,
        [a]
      )
    ).toEqual([{ note: 'STEM Brief invitation (Outbox)' }]);
    const [ac] = await t.owner<{ id: string }>(
      `select id from public.fr_contacts where email = 'csi@acme.example.org'`
    );
    await expect(t.as(FUND, `select public.fr_invite_newsletter($1)`, [ac?.id])).rejects.toThrow(
      /invited already/
    );
    // The subscribe link is the double opt-in: confirming subscribes Acme.
    const token = /#confirm=([0-9a-f]+)/.exec(ia?.body ?? '')?.[1];
    await t.anon(`select public.newsletter_confirm($1)`, [token]);
    expect(await state(a)).toBe('subscribed');
  });

  it('marks the organisation do not contact when the reply says no thanks', async () => {
    await signOff('newsletter_subscriptions');
    await signOff('newsletter_invite');
    const a = await card('Acme Mining');
    await keep(a);
    await contact(a, 'CSI office', 'csi@acme.example.org');
    const b = await card('Bright Bank');
    await keep(b);
    await contact(b, 'Foundation', 'foundation@bright.example.org');
    await t.as(ROOT, `select public.ob_sending_set(true, null)`);
    await t.as(ROOT, `select public.ob_kind_set($1, $2, 'Robots For All', 20, '{}')`, [
      'stem_brief_invite',
      'brief@robotsforall.org.za'
    ]);
    const [ia, ib] = (await items()).sort((x, y) => x.recipient.localeCompare(y.recipient));
    await t.as(ROOT, `select public.ob_send($1, $2)`, [ia?.id, 'csi@acme.example.org']);
    await t.as(ROOT, `select public.ob_send($1, $2)`, [ib?.id, 'foundation@bright.example.org']);
    // Bright asks a question (quoting the invitation's "no thanks" line): not a decline.
    await t.service(
      `select public.ob_reply_receive($1, 'foundation@bright.example.org', 'Re', $2)`,
      [
        ib?.reply_token,
        'Which schools do you work with?\n\n> reply "no thanks" or write to privacy@'
      ]
    );
    expect(await state(b)).toBe('invited');
    // Acme says No thanks.
    await t.service(`select public.ob_reply_receive($1, 'csi@acme.example.org', 'Re', $2)`, [
      ia?.reply_token,
      '\nNo, thanks!\n\n> Dear Acme Mining team,'
    ]);
    expect(await state(a)).toBe('do_not_contact');
    expect(
      await t.owner(`select 1 from public.newsletter_subscribers where organisation_id = $1`, [a])
    ).toEqual([]);
  });

  it('knows a no thanks', async () => {
    const no = async (body: string) =>
      (await t.owner<{ r: boolean }>(`select public.fr_invite_no_thanks($1) r`, [body]))[0]?.r;
    expect(await no('No thanks')).toBe(true);
    expect(await no('no thank you.')).toBe(true);
    expect(await no('  NO THANKS\nregards')).toBe(true);
    expect(await no('Not now, maybe next year')).toBe(false);
    expect(await no('Yes please, but no thanks to the WhatsApp')).toBe(false);
    expect(await no('> no thanks')).toBe(false);
  });
});
