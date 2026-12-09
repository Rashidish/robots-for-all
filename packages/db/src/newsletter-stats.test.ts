// Newsletter NL-d2 (migration 0141): newsletter statistics into stats_daily, counts only:
// subscribers by channel and section, sends, leaving and archive views; build_stats includes them.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
});

const stat = (measure: string) =>
  t.owner<{ kind: string | null; item: string | null; language: string | null; value: number }>(
    `select kind, item, language, value::int as value from public.stats_daily
      where measure = $1 order by kind, item, language`,
    [measure]
  );

describe('newsletter statistics (NL-10)', () => {
  it('counts subscribers, sends, leaving and archive views, and no one person', async () => {
    await t.owner(
      `insert into public.newsletter_subscribers (email, sections, language, status, wording_version,
         confirmed_at)
       values ('a@example.org', '{teachers,parents}', 'en', 'active', '0.1', now()),
              ('b@example.org', '{teachers}', 'zu', 'active', '0.1', now()),
              ('c@example.org', '{teachers}', 'en', 'pending', '0.1', null)`
    );
    const [issue] = await t.owner<{ id: string }>(
      `insert into public.newsletter_issues (month, adult, child, status, published_at)
       values ('2026-12', '{"en": {"title": "News", "blocks": []}}',
               '{"en": {"title": "News", "blocks": []}}', 'published', now()) returning id`
    );
    await t.owner(
      `insert into public.newsletter_sends (issue, subscriber, ok)
       select $1, id, email <> 'b@example.org' from public.newsletter_subscribers
        where status = 'active'`,
      [issue?.id]
    );
    await t.owner(
      `insert into public.newsletter_suppressed (email_hash, reason)
       values (repeat('a', 64), 'unsubscribed'), (repeat('b', 64), 'bounced')`
    );
    await t.owner(`insert into public.newsletter_views (month, views) values ('2026-12', 7)`);

    await t.service(`select public.build_stats()`);
    expect(await stat('newsletter_subscribers')).toEqual([
      { kind: 'email', item: 'parents', language: 'en', value: 1 },
      { kind: 'email', item: 'teachers', language: 'en', value: 1 },
      { kind: 'email', item: 'teachers', language: 'zu', value: 1 }
    ]);
    expect(await stat('newsletter_sends')).toEqual([
      { kind: 'refused', item: null, language: 'zu', value: 1 },
      { kind: 'sent', item: null, language: 'en', value: 1 }
    ]);
    expect((await stat('newsletter_leaving')).map((r) => [r.kind, r.value])).toEqual([
      ['bounced', 1],
      ['unsubscribed', 1]
    ]);
    expect(await stat('newsletter_views')).toEqual([
      { kind: null, item: '2026-12', language: null, value: 7 }
    ]);

    // Built again the same day: the same counts, not doubled.
    await t.service(`select public.build_newsletter_stats()`);
    expect((await stat('newsletter_views'))[0]?.value).toBe(7);
    expect(await stat('newsletter_subscribers')).toHaveLength(3);
  });
});
