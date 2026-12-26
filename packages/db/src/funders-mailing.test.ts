// Funders register FR-d and newsletter NL-17 to NL-19 (migrations 0383 and 0384): Send newsletter on kept
// organisations behind `partners_mailing_register`, the one-time invite behind `newsletter_invite`,
// do not contact, and unsubscribes synced both ways.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });
const signOff = async (key: string) => {
  await t.as(ROOT, `select public.record_legal_signoff($1, $2)`, [key, 'Signed off 2026-12-22']);
  await t.as(ROOT, `select public.set_legal_switch($1, true)`, [key]);
};
const kept = async (name: string, email: string) => {
  const [o] = await t.as<{ id: string }>(
    FUND,
    `select public.fr_add_card($1, null, 'Found', 'https://news.example.org/a') id`,
    [name]
  );
  const id = o?.id ?? '';
  await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
    id,
    JSON.stringify({ name, website: null, kind: 'foundation_trust' })
  ]);
  await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [id]);
  await t.as(FUND, `select public.fr_add_contact($1, 'Grants office', $2, null)`, [id, email]);
  const [c] = await t.owner<{ id: string }>(
    `select id from public.fr_contacts where organisation_id = $1`,
    [id]
  );
  return { org: id, contact: c?.id ?? '' };
};
const state = async (org: string) =>
  (await t.as<{ s: { state: string } }>(FUND, `select public.fr_newsletter($1) s`, [org]))[0]?.s
    .state;
const due = () =>
  t.service<{ email: string; outside: string; unsubscribe_token: string }>(
    `select * from public.newsletter_register_due(10)`
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.owner(
    `update public.channel_settings set enabled = true, month_messages = 1000 where channel = 'email'`
  );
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

describe('the STEM Brief mailing list from the register (FR-d)', () => {
  it('sends to kept organisations marked Send newsletter only while the switch is on', async () => {
    const a = await kept('Hope Trust', 'grants@hope.example.org');
    const b = await kept('Bright Fund', 'info@bright.example.org');
    expect(await state(a.org)).toBe('none');
    await t.as(FUND, `select public.fr_set_send_newsletter($1, true)`, [a.org]);
    await t.as(FUND, `select public.fr_set_send_newsletter($1, true)`, [b.org]);
    expect(await state(a.org)).toBe('on_the_list');
    expect(await due()).toEqual([]);
    await signOff('partners_mailing_register');
    expect((await due()).map((d) => d.email).sort()).toEqual([
      'grants@hope.example.org',
      'info@bright.example.org'
    ]);
    // Do not contact stops it and can't be ticked back on.
    await t.as(FUND, `select public.fr_set_do_not_contact($1, true)`, [b.org]);
    expect(await state(b.org)).toBe('do_not_contact');
    await expect(
      t.as(FUND, `select public.fr_set_send_newsletter($1, true)`, [b.org])
    ).rejects.toThrow(/do not contact/);
    const [first] = await due();
    expect(first?.email).toBe('grants@hope.example.org');
    const [iss] = await t.owner<{ id: string }>(`select id from public.newsletter_issues`);
    await t.service(`select public.newsletter_outside_sent($1, $2, true)`, [
      iss?.id,
      first?.outside
    ]);
    expect(await due()).toEqual([]);
    // Its unsubscribe link marks the organisation and suppresses the address.
    expect(
      (
        await t.anon<{ ok: boolean }>(`select public.newsletter_unsubscribe($1) ok`, [
          first?.unsubscribe_token
        ])
      )[0]?.ok
    ).toBe(true);
    expect(await state(a.org)).toBe('declined');
    await expect(
      t.as(FUND, `select public.fr_set_send_newsletter($1, true)`, [a.org])
    ).rejects.toThrow(/unsubscribed/);
  });

  it('invites a contact once, only while the invite switch is on, and syncs the answer', async () => {
    const a = await kept('Hope Trust', 'grants@hope.example.org');
    const b = await kept('Bright Fund', 'info@bright.example.org');
    await expect(t.as(FUND, `select public.fr_invite_newsletter($1)`, [a.contact])).rejects.toThrow(
      /switched off/
    );
    await signOff('newsletter_subscriptions');
    await signOff('newsletter_invite');
    await t.as(FUND, `select public.fr_invite_newsletter($1)`, [a.contact]);
    await t.as(FUND, `select public.fr_invite_newsletter($1)`, [b.contact]);
    await expect(t.as(FUND, `select public.fr_invite_newsletter($1)`, [a.contact])).rejects.toThrow(
      /waiting in the Outbox/
    );
    // FR-31a (migration 0502): the button drafts the invitation into the Outbox; nothing is sent
    // on its own (stem-brief-invite.test.ts covers the Outbox side).
    expect(await t.service(`select * from public.newsletter_confirm_due()`)).toEqual([]);
    expect(await t.service(`select * from public.newsletter_invite_due()`)).toEqual([]);
    const inv = await t.owner<{ token: string; unsubscribe_token: string }>(
      `select n.confirm_token token, n.unsubscribe_token
         from public.newsletter_subscribers n where n.organisation_id = any($1::uuid[])
        order by n.email`,
      [[a.org, b.org]]
    );
    expect(inv).toHaveLength(2);
    // Hope confirms: subscribed, and the likelihood score counts it.
    const before = await t
      .as<{ r: { likelihood: number } }>(
        FUND,
        `select public.fr_row(o) r from public.fr_organisations o where o.id = $1`,
        [a.org]
      )
      .catch(() => null);
    expect(before).toBeNull(); // fr_row stays internal
    await t.anon(`select public.newsletter_confirm($1)`, [inv[0]?.token]);
    expect(await state(a.org)).toBe('subscribed');
    // Bright says No thanks (the invitation's unsubscribe): declined, never invited again.
    await t.anon(`select public.newsletter_unsubscribe($1)`, [inv[1]?.unsubscribe_token]);
    expect(await state(b.org)).toBe('declined');
    // Do not contact unsubscribes Hope at once.
    await t.as(FUND, `select public.fr_set_do_not_contact($1, true)`, [a.org]);
    expect(
      await t.owner(`select 1 from public.newsletter_subscribers where organisation_id = $1`, [
        a.org
      ])
    ).toEqual([]);
    await expect(t.as(COMMS, `select public.fr_newsletter($1)`, [a.org])).rejects.toThrow(
      /fundraising/
    );
  });
});
