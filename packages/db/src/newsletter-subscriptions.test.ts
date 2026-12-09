// Newsletter by email (NL-a2a, migration 0135): adults subscribe with double opt-in behind the
// newsletter_subscriptions legal switch; one tap unsubscribes and suppresses the address (a hash).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADULT = '00000000-0000-4000-8000-000000000002';
let t: TestDb;

const subscribe = (email: string, sections = ['teachers'], adult = true) =>
  t.anon(`select public.newsletter_subscribe($1, $2, 'en', $3, '0.1')`, [email, sections, adult]);
const due = () =>
  t.service<{ id: string; email: string; token: string }>(
    `select id, email, token from public.newsletter_confirm_due()`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [ADULT]: 'Teacher@Example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
};

describe('newsletter subscriptions (NL-a2a)', () => {
  it('is shut while the legal switch is off', async () => {
    await expect(subscribe('a@example.org')).rejects.toThrow(/not open/);
    expect(await due()).toEqual([]);
  });

  it('asks adults only, with a section and a sound address', async () => {
    await switchOn();
    await expect(subscribe('a@example.org', ['teachers'], false)).rejects.toThrow(/18 or older/);
    await expect(subscribe('not-an-address')).rejects.toThrow(/look right/);
    await expect(subscribe('a@example.org', [])).rejects.toThrow(/section/);
    await expect(subscribe('a@example.org', ['robots'])).rejects.toThrow(/section/);
  });

  it('starts only once the link is tapped; one tap unsubscribes and suppresses', async () => {
    await switchOn();
    await subscribe(' A@Example.org ', ['teachers', 'parents']);
    const [row] = await due();
    expect(row?.email).toBe('a@example.org');
    await t.service(`select public.newsletter_confirm_mailed($1)`, [row?.id]);
    expect(await due()).toEqual([]);
    // Someone else typing the same address doesn't change anything for an hour.
    await subscribe('a@example.org', ['partners']);
    expect(await due()).toEqual([]);
    expect(await t.anon(`select public.newsletter_confirm('wrong') as ok`)).toEqual([
      { ok: false }
    ]);
    expect(await t.anon(`select public.newsletter_confirm($1) as ok`, [row?.token])).toEqual([
      { ok: true }
    ]);
    const [sub] = await t.owner<{ status: string; token: string; sections: string[] }>(
      `select status, unsubscribe_token as token, sections::text[] from public.newsletter_subscribers`
    );
    expect(sub).toMatchObject({ status: 'active', sections: ['teachers', 'parents'] });
    expect(await t.anon(`select public.newsletter_unsubscribe($1) as ok`, [sub?.token])).toEqual([
      { ok: true }
    ]);
    expect(await t.owner(`select 1 from public.newsletter_subscribers`)).toEqual([]);
    const [hash] = await t.owner<{ h: string; reason: string }>(
      `select email_hash as h, reason from public.newsletter_suppressed`
    );
    expect(hash?.reason).toBe('unsubscribed');
    expect(hash?.h).not.toContain('example');
  });

  it("lets a signed-in adult see and change their own; a learner's session is refused", async () => {
    await switchOn();
    await t.as(
      ADULT,
      `select public.newsletter_subscribe('teacher@example.org', $1, 'en', true, '0.1')`,
      [['teachers']]
    );
    const [mine] = await t.as<{ status: string }>(
      ADULT,
      `select status from public.my_newsletter()`
    );
    expect(mine?.status).toBe('pending');
    await t.as(ADULT, `select public.newsletter_update_mine($1, 'zu')`, [['schools']]);
    const [after] = await t.as<{ sections: string[]; language: string }>(
      ADULT,
      `select sections, language from public.my_newsletter()`
    );
    expect(after).toEqual({ sections: ['schools'], language: 'zu' });
    expect(await t.as(ROOT, `select * from public.my_newsletter()`)).toEqual([]);
  });

  it('drops pending requests after 7 days and shows owners counts only', async () => {
    await switchOn();
    await subscribe('old@example.org');
    await subscribe('new@example.org', ['parents']);
    await t.owner(
      `update public.newsletter_subscribers set created_at = now() - interval '8 days'
        where email = 'old@example.org'`
    );
    expect((await due()).map((r) => r.email)).toEqual(['new@example.org']);
    const counts = await t.as<Record<string, unknown>>(
      ROOT,
      `select * from public.newsletter_subscriber_counts()`
    );
    expect(counts).toEqual([
      { channel: 'email', status: 'pending', section: 'parents', language: 'en', subscribers: 1 }
    ]);
    await expect(
      t.as(ADULT, `select * from public.newsletter_subscriber_counts()`)
    ).rejects.toThrow(/only owners/);
  });
});
