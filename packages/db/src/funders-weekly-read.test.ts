// Partners and funders register FR-b2c1 (migrations 0527 and 0528; funders register §12a): the
// weekly read's own role, fr_collector, runs only its nine wrappers; what it saves has no person;
// the run's heartbeat and audit row are recorded; nobody else can use the wrappers.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const STRANGER = '00000000-0000-4000-8000-000000000012';
const WRAPPERS = [
  'fr_run_collect_card',
  'fr_run_collect_low',
  'fr_run_collector_checked',
  'fr_run_finished',
  'fr_run_inbox_taken',
  'fr_run_inbox_waiting',
  'fr_run_mark_seen',
  'fr_run_plan',
  'fr_run_unseen'
];
let t: TestDb;
let feed: string;

/** As the weekly read: Supabase's API switched to fr_collector by the run's token. */
const run = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ role: 'fr_collector' })
  ]);
  await t.db.exec('set role fr_collector');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
};

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [STRANGER]: 'other@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  const rows = await t.owner<{ id: string }>(
    `insert into public.fr_collectors (kind, url, label)
     values ('feed', 'https://example.org/feed.xml', 'Example feed') returning id`
  );
  feed = rows[0]?.id as string;
});

describe('the weekly read', () => {
  it('reads the plan and saves a card with no person, audited', async () => {
    const plan = await run<{ p: { sources: { id: string }[] } }>(`select public.fr_run_plan() p`);
    expect(plan[0]?.p.sources.map((s) => s.id)).toEqual([feed]);
    const key = 'a'.repeat(64);
    const unseen = await run<{ k: string }>(`select k from public.fr_run_unseen($1, $2) k`, [
      feed,
      [key]
    ]);
    expect(unseen.map((u) => u.k)).toEqual([key]);
    await run(`select public.fr_run_collect_card($1)`, [
      {
        collector_id: feed,
        item_key: key,
        name: 'Ubuntu Robotics Trust',
        fact: 'Robotics grants',
        url: 'https://example.org/grants',
        fit_tags: ['robotics_kits']
      }
    ]);
    await run(`select public.fr_run_collector_checked($1, 'ok', null)`, [feed]);
    const cards = await t.owner<{ name: string; card: string; updated_by: string | null }>(
      `select name, card, updated_by from public.fr_organisations`
    );
    expect(cards).toEqual([{ name: 'Ubuntu Robotics Trust', card: 'to_check', updated_by: null }]);
    const audit = await t.owner<{ user_id: string | null }>(
      `select user_id from public.audit_log where action = 'funders.card_collected'`
    );
    expect(audit).toEqual([{ user_id: null }]);
    // Seen now, so a second run adds nothing.
    expect(await run(`select k from public.fr_run_unseen($1, $2) k`, [feed, [key]])).toEqual([]);
  });

  it('records its heartbeat and one audit row as funders-weekly-read', async () => {
    await run(`select public.fr_run_finished($1)`, [{ checked: 3, cards: 1, low: 2, problems: 0 }]);
    const beat = await t.owner<{ job: string }>(
      `select job from public.telemetry_heartbeats where job = 'funders_read'`
    );
    expect(beat).toHaveLength(1);
    const audit = await t.owner<{ after: Record<string, unknown> }>(
      `select after from public.audit_log where action = 'funders.weekly_read'`
    );
    expect(audit[0]?.after).toEqual({
      actor: 'funders-weekly-read',
      checked: 3,
      cards: 1,
      low: 2,
      problems: 0
    });
  });

  it('can run its nine wrappers and nothing a signed-out visitor cannot', async () => {
    const only = await t.owner<{ name: string }>(
      `select p.proname name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('fr_collector', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute')
       order by 1`
    );
    expect(only.map((a) => a.name)).toEqual(WRAPPERS);
    const tables = await t.owner<{ n: number }>(
      `select count(*)::int n from pg_class c join pg_namespace s on s.oid = c.relnamespace
       where s.nspname = 'public' and c.relkind in ('r', 'v')
         and has_table_privilege('fr_collector', c.oid, 'select, insert, update, delete')`
    );
    expect(tables[0]?.n).toBe(0);
    await expect(run(`select public.fr_collect_plan(false, 10)`)).rejects.toThrow(
      /permission denied/
    );
    await expect(run(`select * from public.fr_organisations`)).rejects.toThrow(/permission denied/);
  });

  it('refuses anyone else, even someone who can run functions', async () => {
    await expect(t.as(STRANGER, `select public.fr_run_plan()`)).rejects.toThrow(
      /permission denied/
    );
    // A token for another role can't use the wrappers' pass inside the register's check.
    await expect(t.service(`select public.fr_run_plan()`)).rejects.toThrow(
      /permission denied|only the weekly read/
    );
    await expect(t.as(STRANGER, `select public.fr_collect_plan(false, 10)`)).rejects.toThrow(
      /fundraising or owner/
    );
  });
});
