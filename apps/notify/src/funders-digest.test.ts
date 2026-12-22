// The funders register's weekly digest email (FR-25, migration 0378).
import { describe, expect, it } from 'vitest';
import { type DigestDue, digestEmail } from './funders-digest';
import { type Env, sendFundersDigest } from './handler';

const row: DigestDue = {
  id: 'd1',
  email: 'owner@example.org',
  week: '2027-03-01',
  body: {
    today: '2027-03-01',
    new_cards: [{ name: 'Bright Futures', score: 12 }],
    deadlines: [{ name: 'Hope Trust', title: 'Kits grant', deadline: '2027-03-20' }],
    reminders: [{ name: 'Hope Trust', title: 'Kits grant', deadline: '2027-03-20', days: 30 }],
    follow_ups: [{ name: 'Old Fund', why: 'try_again', on: '2027-02-28' }],
    reports: [],
    flags: [{ name: 'Hope Trust', fact: 'How to apply', flag: 'dead' }],
    rechecks_due: 0
  }
};
const env = {
  SUPABASE_URL: 'https://db.example.org',
  SUPABASE_SERVICE_ROLE_KEY: 'k'
} as unknown as Env;

describe('the funders digest email (FR-25)', () => {
  it('lists the week and links to the back office, without a named person', () => {
    const m = digestEmail(row, 'https://admin.example.org/');
    expect(m.subject).toBe('Funders this week (2027-03-01): 1 deadline in the next 30 days');
    expect(m.text).toContain('- Bright Futures (score 12)');
    expect(m.text).toContain('- 2027-03-20: Hope Trust, Kits grant');
    expect(m.text).toContain('- Old Fund: declined, try again from 2027-02-28');
    expect(m.text).toContain('Reports owed\nNone.');
    expect(m.text).toContain('- Hope Trust: How to apply (not reachable)');
    expect(m.text).toContain('https://admin.example.org/funders/week/');
  });

  it('runs the upkeep first and marks an email sent only once it went', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push(fn);
      return new Response(fn === 'fr_digest_mail_due' ? JSON.stringify([row]) : '{}', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    const down = await sendFundersDigest(env, {
      fetch,
      email: () => Promise.resolve({ ok: false, error: 'down', final: false })
    });
    expect(down).toBe(0);
    expect(calls).toEqual(['fr_upkeep', 'fr_digest_mail_due']);
    const sent: string[] = [];
    const n = await sendFundersDigest(env, {
      fetch,
      email: (m) => {
        sent.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['owner@example.org']);
    expect(calls.at(-1)).toBe('fr_digest_mailed');
  });
});
