// Mail inboxes (migration 0372, public) and the funding inbox (migration 0373, private): the
// notify Worker's mail is kept only for a listed sender; listed senders are the register's inbox
// collectors; the back office takes waiting mail, which clears its body.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const one = async <T>(sql: string, args: unknown[] = []): Promise<T> => {
  const r = (await t.as<{ v: T }>(FUND, sql, args))[0];
  if (!r) throw new Error('no row');
  return r.v;
};
const sender = (p: Record<string, unknown>) =>
  one<string>(`select public.fr_save_collector(null, $1) v`, [
    JSON.stringify({ kind: 'inbox', ...p })
  ]);
const receive = async (domain: string, subject = 'News', body = '<h2>Coding</h2>') =>
  (
    await t.service<{ r: string }>(
      `select public.mail_inbox_receive('funding', $1, $2, 'html', $3) r`,
      [domain, subject, body]
    )
  )[0]?.r;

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

describe('mail inboxes', () => {
  it('take mail from the service only, and nobody reads the tables', async () => {
    await expect(
      t.as(FUND, `select public.mail_inbox_receive('funding', 'a.example.org', 'x', 'text', 'y')`)
    ).rejects.toThrow();
    await expect(
      t.anon(`select public.mail_inbox_receive('funding', 'a.example.org', 'x', 'text', 'y')`)
    ).rejects.toThrow();
    await expect(t.as(FUND, `select * from public.mail_inbox`)).rejects.toThrow();
    await expect(t.as(FUND, `select * from public.mail_inbox_senders`)).rejects.toThrow();
    await expect(t.as(EDITOR, `select * from public.fr_inbox_waiting(10)`)).rejects.toThrow(
      /fundraising/
    );
  });

  it('keep mail only from a listed sender or its subdomain, while the sender is active', async () => {
    expect(await receive('news.hope.example.org')).toBe('not listed');
    const id = await sender({ url: 'https://hope.example.org', label: 'Hope news' });
    expect(await receive('news.hope.example.org', 'Our\nnews')).toBe('kept');
    expect(await receive('hope.example.org')).toBe('kept');
    expect(await receive('nothope.example.org')).toBe('not listed');
    expect(await receive('evilhope.example.org')).toBe('not listed');
    await t.as(FUND, `select public.fr_save_collector($1, $2)`, [
      id,
      JSON.stringify({ url: 'https://hope.example.org', label: 'Hope news', active: false })
    ]);
    expect(await receive('hope.example.org')).toBe('not listed');
    await t.as(FUND, `select public.fr_remove_collector($1)`, [id]);
    expect(await t.owner(`select * from public.mail_inbox_senders`)).toEqual([]);
  });

  it('give waiting mail with its sender, clear it once taken, and leave feeds alone', async () => {
    await expect(sender({ url: 'https://hope.example.org/news', label: 'Bad' })).rejects.toThrow();
    const a = await sender({ url: 'https://example.org', label: 'Example' });
    const b = await sender({
      url: 'https://hope.example.org',
      label: 'Hope news',
      funder_name: 'Hope Trust'
    });
    await receive('news.hope.example.org', 'Our news');
    await receive('example.org', 'Other');
    expect(await one<{ waiting: number }>(`select public.fr_inbox_count() v`)).toMatchObject({
      waiting: 2
    });
    const waiting = await t.as<{ m: Record<string, unknown> & { collector: { id: string } } }>(
      FUND,
      `select m from public.fr_inbox_waiting(10) m`
    );
    expect(waiting.map((w) => [w.m.subject, w.m.collector.id])).toEqual([
      ['Our news', b],
      ['Other', a]
    ]);
    const first = waiting[0]?.m.id as string;
    await t.as(FUND, `select public.fr_inbox_taken($1, 'ok: 1 item, 1 to check')`, [first]);
    expect(
      await t.owner<{ body: string; taken: boolean }>(
        `select body, taken_at is not null taken from public.mail_inbox where id = $1`,
        [first]
      )
    ).toEqual([{ body: '', taken: true }]);
    const plan = await one<{ sources: unknown[] }>(`select public.fr_collect_plan(true, 10) v`);
    expect(plan.sources).toEqual([]);
    const list = await t.as<{ c: { id: string; last_status: string | null } }>(
      FUND,
      `select c from public.fr_collectors() c`
    );
    expect(list.find((x) => x.c.id === b)?.c.last_status).toBe('ok: 1 item, 1 to check');
    // An inbox item can become a card like a feed item.
    const org = await one<string>(`select public.fr_collect_card($1) v`, [
      JSON.stringify({
        collector_id: b,
        item_key: 'c'.repeat(64),
        name: 'Hope Trust',
        fact: 'Coding grants',
        url: 'https://hope.example.org',
        fit_tags: []
      })
    ]);
    expect(org).toMatch(/^[0-9a-f-]{36}$/);
  });
});
