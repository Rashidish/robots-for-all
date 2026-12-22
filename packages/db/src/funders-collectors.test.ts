// Partners and funders register FR-b1 (migration 0370): feeds and watched pages, items seen once,
// cards from matched items joining organisations by domain or name (FR-17), funding calls found
// by the collectors waiting for a person (FR-18), the low match list and the kind keywords.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
const KEY = 'a'.repeat(64);
let t: TestDb;

interface Row {
  id: string;
  name: string;
  card: string;
  kind: string | null;
  fit_tags: string[];
  next_deadline: string | null;
  pending_calls: number;
  found_excerpt: string | null;
}

const one = async <T>(sql: string, args: unknown[] = []): Promise<T> => {
  const r = (await t.as<{ v: T }>(FUND, sql, args))[0];
  if (!r) throw new Error('no row');
  return r.v;
};
const collector = (p: Record<string, unknown>) =>
  one<string>(`select public.fr_save_collector(null, $1) v`, [JSON.stringify(p)]);
const collect = (p: Record<string, unknown>) =>
  one<string>(`select public.fr_collect_card($1) v`, [JSON.stringify(p)]);
const queue = () =>
  t.as<{ r: Row }>(FUND, `select r from public.fr_queue() r`).then((x) => x.map((y) => y.r));
const register = () =>
  t.as<{ r: Row }>(FUND, `select r from public.fr_register() r`).then((x) => x.map((y) => y.r));

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FUND]: 'fund@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('funders collectors', () => {
  it('are for the owner and the fundraising role only', async () => {
    await expect(t.as(EDITOR, `select * from public.fr_collectors()`)).rejects.toThrow(
      /fundraising/
    );
    await expect(t.as(FUND, `select * from public.fr_collectors`)).rejects.toThrow();
    await expect(t.anon(`select * from public.fr_low_match`)).rejects.toThrow();
  });

  it('keeps feeds and pages: https only, a page names its organisation', async () => {
    await expect(
      collector({ kind: 'feed', url: 'http://news.example.org/feed', label: 'News' })
    ).rejects.toThrow();
    await expect(
      collector({ kind: 'page', url: 'https://hope.example.org/csi', label: 'Hope CSI' })
    ).rejects.toThrow();
    const id = await collector({
      kind: 'page',
      url: 'https://hope.example.org/csi',
      label: 'Hope CSI',
      funder_name: 'Hope Trust'
    });
    await t.as(FUND, `select public.fr_collector_checked($1, 'ok: first read stored', 'Apply')`, [
      id
    ]);
    const plan = await one<{ sources: { id: string; last_text: string }[]; kinds: object }>(
      `select public.fr_collect_plan(false, 10) v`
    );
    // Read today, so not due again for a week; forcing reads it anyway.
    expect(plan.sources).toEqual([]);
    expect(Object.keys(plan.kinds)).toContain('foundation_trust');
    const forced = await one<{ sources: { last_text: string }[] }>(
      `select public.fr_collect_plan(true, 10) v`
    );
    expect(forced.sources[0]?.last_text).toBe('Apply');
    const list = await t.as<{ c: Record<string, unknown> }>(
      FUND,
      `select c from public.fr_collectors() c`
    );
    expect(list[0]?.c).not.toHaveProperty('last_text');
  });

  it('makes a to check card with tags, kind and a waiting call; joins by domain (acceptance 1, 3)', async () => {
    const feed = await collector({
      kind: 'feed',
      url: 'https://news.example.org/feed',
      label: 'News'
    });
    const a = await collect({
      collector_id: feed,
      item_key: KEY,
      name: 'Ubuntu Education Trust',
      website: 'https://ubuntu.example.org',
      fact: 'Ubuntu Education Trust opens a call',
      url: 'https://news.example.org/1',
      excerpt: 'Coding in the Foundation Phase, closing date 31 March',
      fit_tags: ['foundation_phase_coding', 'not_a_tag'],
      kind: 'foundation_trust',
      title: 'Coding call',
      deadline: '2099-03-31',
      amount: 500000
    });
    expect(
      await t.as<{ k: string }>(FUND, `select k from public.fr_unseen($1, array[$2, $3]) k`, [
        feed,
        KEY,
        'b'.repeat(64)
      ])
    ).toEqual([{ k: 'b'.repeat(64) }]);
    let q = await queue();
    expect(q.map((r) => [r.name, r.kind, r.fit_tags, r.pending_calls, r.next_deadline])).toEqual([
      ['Ubuntu Education Trust', 'foundation_trust', ['foundation_phase_coding'], 1, null]
    ]);
    expect(q[0]?.found_excerpt).toMatch(/closing date/);

    const b = await collect({
      collector_id: feed,
      name: 'Another name',
      website: 'https://www.ubuntu.example.org/news',
      url: 'https://news.example.org/2',
      fit_tags: ['girls_stem']
    });
    expect(b).toBe(a);
    q = await queue();
    expect(q[0]?.fit_tags.sort()).toEqual(['foundation_phase_coding', 'girls_stem']);

    // Keeping the card accepts its calls, so the deadline now counts.
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a]);
    const reg = await register();
    expect([reg[0]?.pending_calls, reg[0]?.next_deadline]).toEqual([0, '2099-03-31']);
  });

  it("a new call for a kept organisation waits in the queue; its labels don't change", async () => {
    const feed = await collector({
      kind: 'feed',
      url: 'https://news.example.org/feed',
      label: 'News'
    });
    const a = await collect({
      collector_id: feed,
      name: 'Hope Trust',
      url: 'https://news.example.org/1',
      fit_tags: ['robotics_kits'],
      kind: 'foundation_trust'
    });
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a]);
    expect(await queue()).toEqual([]);
    await collect({
      collector_id: feed,
      name: 'The Hope Trust',
      url: 'https://news.example.org/2',
      fit_tags: ['girls_stem'],
      deadline: '2099-05-01'
    });
    const q = await queue();
    expect(q.map((r) => [r.name, r.card, r.fit_tags, r.pending_calls])).toEqual([
      ['Hope Trust', 'kept', ['robotics_kits'], 1]
    ]);
    expect((await register())[0]?.next_deadline).toBeNull();
    await expect(
      t.as(FUND, `select public.fr_decide($1, 'snooze', null, null)`, [a])
    ).rejects.toThrow(/new funding calls/);
    await expect(
      t.as(FUND, `select public.fr_decide($1, 'reject', '', null)`, [a])
    ).rejects.toThrow(/reason/);
    await t.as(FUND, `select public.fr_decide($1, 'reject', 'Not for us', null)`, [a]);
    const reg = await register();
    expect([reg[0]?.card, reg[0]?.pending_calls]).toEqual(['kept', 0]);
    expect(await queue()).toEqual([]);
  });

  it('a rejected organisation only gains the source', async () => {
    const feed = await collector({
      kind: 'feed',
      url: 'https://news.example.org/feed',
      label: 'News'
    });
    const a = await collect({
      collector_id: feed,
      name: 'Hope Trust',
      url: 'https://news.example.org/1',
      fit_tags: []
    });
    await t.as(FUND, `select public.fr_decide($1, 'reject', 'Sports only', null)`, [a]);
    await collect({
      collector_id: feed,
      name: 'Hope Trust',
      url: 'https://news.example.org/2',
      fit_tags: [],
      deadline: '2099-01-01'
    });
    expect(await queue()).toEqual([]);
    const o = await one<{ sources: number; opportunities: unknown[] }>(
      `select public.fr_organisation($1) v`,
      [a]
    );
    expect([o.sources, o.opportunities.length]).toEqual([2, 0]);
  });

  it('keeps low matches for a look, and a person can turn one into a card (FR-14)', async () => {
    const feed = await collector({
      kind: 'feed',
      url: 'https://news.example.org/feed',
      label: 'News'
    });
    await t.as(FUND, `select public.fr_collect_low($1)`, [
      JSON.stringify({
        collector_id: feed,
        item_key: KEY,
        title: 'Sports day',
        url: 'https://news.example.org/9',
        excerpt: 'A fun run'
      })
    ]);
    await t.as(FUND, `select public.fr_collect_low($1)`, [
      JSON.stringify({
        collector_id: feed,
        title: 'Library week',
        url: 'https://news.example.org/10'
      })
    ]);
    const low = await t.as<{ l: { id: string; title: string; source: string } }>(
      FUND,
      `select l from public.fr_low_matches() l`
    );
    expect(low.map((x) => [x.l.title, x.l.source]).sort()).toEqual([
      ['Library week', 'News'],
      ['Sports day', 'News']
    ]);
    const sports = low.find((x) => x.l.title === 'Sports day')?.l.id;
    const library = low.find((x) => x.l.title === 'Library week')?.l.id;
    await t.as(FUND, `select public.fr_low_decide($1, null)`, [library]);
    const org = await one<string>(`select public.fr_low_decide($1, 'Run Club Trust') v`, [sports]);
    expect(await t.as(FUND, `select l from public.fr_low_matches() l`)).toEqual([]);
    expect((await queue()).map((r) => [r.id, r.name, r.found_excerpt])).toEqual([
      [org, 'Run Club Trust', 'A fun run']
    ]);
    // Old low matches are cleared.
    await t.owner(
      `insert into public.fr_low_match (title, url, found_on) values ('Old', 'https://x.example.org', current_date - 61)`
    );
    await t.as(FUND, `select l from public.fr_low_matches() l`);
    expect(await t.owner(`select * from public.fr_low_match`)).toEqual([]);
  });

  it('edits kind keywords, and audits collector changes', async () => {
    await t.as(
      FUND,
      `select public.fr_save_kind_keywords('government', array[' Lottery ', 'SETA', ''])`
    );
    expect(
      await one<Record<string, string[]>>(`select public.fr_kind_keyword_list() v`)
    ).toMatchObject({
      government: expect.arrayContaining(['lottery', 'seta'])
    });
    await expect(
      t.as(FUND, `select public.fr_save_kind_keywords('knitting', array['x'])`)
    ).rejects.toThrow(/kind/);
    const id = await collector({
      kind: 'feed',
      url: 'https://news.example.org/feed',
      label: 'News'
    });
    await t.as(FUND, `select public.fr_remove_collector($1)`, [id]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'funders.%' order by id`
    );
    expect(audit.map((x) => x.action)).toEqual([
      'funders.kind_keywords',
      'funders.collector',
      'funders.collector_removed'
    ]);
  });
});
