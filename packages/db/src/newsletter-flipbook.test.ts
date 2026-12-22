// Newsletter NL-f (migration 0379): the STEM Brief flipbook. The issue's PDF is part of the adult
// edition (our own /newsletter/pdf/ files only, never the child edition) and comes back from the
// archive; opens and downloads are anonymous counters per issue and day, into stats_daily.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [COMMS]: 'comms@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

const issue = (adult: object, status = 'published', special = 0) =>
  t.owner(
    `insert into public.newsletter_issues (month, special, adult, child, status, published_at)
     values ('2026-12', $3, $1, '{"en": {"title": "News", "blocks": []}}', $2, now())`,
    [JSON.stringify(adult), status, special]
  );

describe('STEM Brief flipbook (NL-20 to NL-26)', () => {
  it('keeps the PDF on our own site and in the adult edition only', async () => {
    await expect(
      issue({ en: { title: 'Brief', blocks: [], pdf: 'https://elsewhere.example/brief.pdf' } })
    ).rejects.toThrow();
    await expect(
      issue({ en: { title: 'Brief', blocks: [], pdf: '/newsletter/pdf/../secret.pdf' } })
    ).rejects.toThrow();
    await expect(
      t.owner(
        `insert into public.newsletter_issues (month, adult, child, status)
         values ('2026-11', '{"en": {"title": "A", "blocks": []}}',
                 '{"en": {"title": "C", "blocks": [], "pdf": "/newsletter/pdf/c.pdf"}}', 'draft')`
      )
    ).rejects.toThrow();
    await issue({
      en: { title: 'Brief', blocks: [], pdf: '/newsletter/pdf/stem-brief-2026-12.pdf' }
    });
    const [row] = await t.anon<{ a: { issues: { pdf: string | null }[] } }>(
      `select public.newsletter_archive('2026-12', 'en') as a`
    );
    expect(row?.a.issues[0]?.pdf).toBe('/newsletter/pdf/stem-brief-2026-12.pdf');
  });

  it('counts opens and downloads of published issues only, nothing about the reader', async () => {
    await issue({ en: { title: 'Brief', blocks: [] } });
    await issue({ en: { title: 'Later', blocks: [] } }, 'draft', 1);
    for (const what of ['open', 'open', 'download', 'scroll'])
      await t.anon(`select public.newsletter_flipbook_count('2026-12', 0, $1)`, [what]);
    await t.anon(`select public.newsletter_flipbook_count('2026-12', 1, 'open')`);
    await t.anon(`select public.newsletter_flipbook_count('2027-01', 0, 'open')`);
    const counts = await t.owner<{ special: number; opens: number; downloads: number }>(
      `select special, opens, downloads from public.newsletter_flipbook_counts`
    );
    expect(counts).toEqual([{ special: 0, opens: 2, downloads: 1 }]);
    // No reader can read the counts; the back office reads them by issue.
    await expect(t.anon(`select * from public.newsletter_flipbook_counts`)).rejects.toThrow();
    await expect(t.anon(`select * from public.newsletter_flipbook_views()`)).rejects.toThrow();
    const views = await t.as(ROOT, `select * from public.newsletter_flipbook_views()`);
    expect(views).toEqual(
      [{ month: '2026-12', special: 0, opens: 2n, downloads: 1n }].map((v) => ({
        ...v,
        opens: expect.anything(),
        downloads: expect.anything()
      }))
    );
    // Into impact reporting.
    await t.service(`select public.build_newsletter_stats()`);
    const stats = await t.owner<{ kind: string; item: string; value: number }>(
      `select kind, item, value::int as value from public.stats_daily
        where measure = 'newsletter_flipbook' order by kind`
    );
    expect(stats).toEqual([
      { kind: 'download', item: '2026-12', value: 1 },
      { kind: 'open', item: '2026-12', value: 2 }
    ]);
  });
});
