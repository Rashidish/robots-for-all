// The Build TB-k2 (migration 0333): *Send me The Build* and *Alerts* are separate ticks; alerts
// alone need no sections; *Send it again* resends the same link, at most three times and not
// within two minutes, answering the same whatever happens.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADULT = '00000000-0000-4000-8000-000000000002';
let t: TestDb;

const subscribe = (email: string, sections: string[], monthly: boolean, alerts: boolean) =>
  t.anon(
    `select public.newsletter_subscribe(p_email => $1, p_sections => $2, p_language => 'en',
       p_adult => true, p_wording => '0.1', p_monthly => $3, p_alerts => $4)`,
    [email, sections, monthly, alerts]
  );
const row = async (email: string) =>
  (
    await t.owner<{ monthly: boolean; alerts: boolean; sections: string[]; resends: number }>(
      `select monthly, alerts, sections::text[] as sections, resends
         from public.newsletter_subscribers where email = $1`,
      [email]
    )
  )[0];
const due = () =>
  t.service<{ id: string; email: string; token: string }>(
    `select id, email, token from public.newsletter_confirm_due()`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [ADULT]: 'parent@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
});

describe('Send me The Build and Alerts (TB-k2)', () => {
  it('needs one tick at least; alerts alone need no section; the old call still works', async () => {
    await expect(subscribe('a@example.org', ['teachers'], false, false)).rejects.toThrow(
      /Send me The Build, Alerts or both/
    );
    await expect(subscribe('a@example.org', [], true, false)).rejects.toThrow(/section/);
    await subscribe('a@example.org', [], false, true);
    expect(await row('a@example.org')).toMatchObject({
      monthly: false,
      alerts: true,
      sections: []
    });
    await subscribe('b@example.org', ['parents'], true, true);
    expect(await row('b@example.org')).toMatchObject({ monthly: true, alerts: true });
    await t.anon(
      `select public.newsletter_subscribe('c@example.org', '{teachers}', 'en', true, '0.1')`
    );
    expect(await row('c@example.org')).toMatchObject({ monthly: true, alerts: false });
  });

  it('lets a signed-in adult change both ticks', async () => {
    await t.anon(
      `select public.newsletter_subscribe('parent@example.org', '{parents}', 'en', true, '0.1')`
    );
    await t.as(ADULT, `select public.newsletter_update_mine('{}', 'en', false, true)`);
    expect(
      await t.as(ADULT, `select monthly, alerts, sections from public.my_newsletter()`)
    ).toEqual([{ monthly: false, alerts: true, sections: [] }]);
    await expect(
      t.as(ADULT, `select public.newsletter_update_mine('{}', 'en', true, false)`)
    ).rejects.toThrow(/section/);
  });
});

describe('Send it again (TB-k2)', () => {
  it('sends the same link again after two minutes, at most three times', async () => {
    await subscribe('a@example.org', ['teachers'], true, false);
    const [first] = await due();
    await t.service(`select public.newsletter_confirm_mailed($1)`, [first?.id]);
    // Too soon: nothing.
    await t.anon(`select public.newsletter_resend('A@example.org')`);
    expect(await due()).toEqual([]);
    for (let i = 1; i <= 4; i++) {
      await t.owner(
        `update public.newsletter_subscribers set confirm_mailed_at = now() - interval '3 minutes'`
      );
      await t.anon(`select public.newsletter_resend('a@example.org')`);
      const again = await due();
      if (i <= 3) {
        expect(again.map((r) => r.token)).toEqual([first?.token]);
        await t.service(`select public.newsletter_confirm_mailed($1)`, [first?.id]);
      } else expect(again).toEqual([]);
    }
    expect((await row('a@example.org'))?.resends).toBe(3);
    // An address that isn't listed answers the same.
    await expect(
      t.anon(`select public.newsletter_resend('nobody@example.org')`)
    ).resolves.toBeDefined();
  });
});
