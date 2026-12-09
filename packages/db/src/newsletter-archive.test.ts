// Newsletter NL-d1 (migration 0140): the public archive shows a month's published issues (adult
// edition, in the language asked for or English) to anyone, and counts views per month only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string) => ({ title, blocks: [{ type: 'text', text: 'Hi' }] });
const publish = async (month: string, adult: Record<string, unknown>, later = false) => {
  const [row] = await t.owner<{ id: string }>(
    `insert into public.newsletter_issues (month, adult, child, writer, status, published_at)
     values ($1, $2::jsonb, $3::jsonb, $4, 'published', now() + $5::interval) returning id`,
    [
      month,
      JSON.stringify(adult),
      JSON.stringify({ en: ed('For learners') }),
      COMMS,
      later ? '2 days' : '-1 hour'
    ]
  );
  return row?.id ?? '';
};
type Archive = {
  issues: { title: string; special: number }[];
  months: string[];
};
const archive = (month: string, lang = 'en') =>
  t
    .anon<{ a: Archive }>(`select public.newsletter_archive($1, $2) as a`, [month, lang])
    .then((r) => r[0]?.a);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

describe('the public archive (NL-9)', () => {
  it('shows published adult editions to anyone, in the language asked for or English', async () => {
    await publish('2026-11', { en: ed('November news') });
    await publish('2026-12', { en: ed('December news'), zu: ed('Izindaba zikaDisemba') });
    await publish('2027-01', { en: ed('Not yet') }, true);
    const dec = await archive('2026-12', 'zu');
    expect(dec?.issues.map((i) => i.title)).toEqual(['Izindaba zikaDisemba']);
    expect(dec?.months).toEqual(['2026-12', '2026-11']);
    expect((await archive('2026-11', 'zu'))?.issues.map((i) => i.title)).toEqual(['November news']);
    expect((await archive('2027-01'))?.issues).toEqual([]);
    expect(JSON.stringify(dec)).not.toContain('For learners');
    await expect(archive('December')).rejects.toThrow(/YYYY-MM/);
  });

  it('counts views of months with an issue, by month only', async () => {
    await publish('2026-12', { en: ed('December news') });
    await archive('2026-12');
    await archive('2026-12');
    await archive('2026-10');
    const views = await t.as<{ month: string; views: number }>(
      COMMS,
      `select * from public.newsletter_archive_views()`
    );
    expect(views).toEqual([{ month: '2026-12', views: 2 }]);
    await expect(t.anon(`select * from public.newsletter_archive_views()`)).rejects.toThrow();
  });
});
