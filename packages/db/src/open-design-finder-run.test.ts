// Open designs OD-b3 (migration 0533; OD-15): the finder's own role, od_finder, runs only its eight
// wrappers; a run starts only while open_designs_finder is on and none started in the last 30
// days; what it saves has no person; its heartbeat and audit row are recorded; nobody else can use
// the wrappers.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000013';
const WRAPPERS = [
  'od_run_caps',
  'od_run_finish',
  'od_run_known',
  'od_run_recheck_save',
  'od_run_save',
  'od_run_source_read',
  'od_run_sources',
  'od_run_start'
];
let t: TestDb;

/** As the finder's run: Supabase's API switched to od_finder by the run's token. */
const run = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ role: 'od_finder' })
  ]);
  await t.db.exec('set role od_finder');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
};
const switchFinder = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_finder', $1)`, [
      'A lawyer confirmed the finder and its sources.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_finder', $1)`, [on]);
};
const startRun = async () =>
  (await run<{ id: string | null }>(`select public.od_run_start() as id`))[0]?.id ?? null;

beforeEach(async () => {
  t = await TestDb.create({
    [EDITOR]: 'editor@example.org',
    [OWNER]: 'owner@example.org',
    [STRANGER]: 'other@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner')`,
    [EDITOR, OWNER]
  );
  await t.as(
    EDITOR,
    `select public.od_source_save(null, 'Designs', 'https://designs.example.org/feed.xml',
       'https://designs.example.org/terms', 'Feeds may be read by anyone.', array['cardboard'], true)`
  );
  await t.as(
    EDITOR,
    `select public.od_source_save(null, 'Paused', 'https://paused.example.org/feed.xml',
       'https://paused.example.org/terms', 'Feeds may be read by anyone.', array[]::text[], false)`
  );
});

describe('the finder on its own (migration 0533)', () => {
  it('checks in every day but starts nothing while open_designs_finder is off', async () => {
    expect(await startRun()).toBeNull();
    expect(await t.owner(`select 1 from public.open_design_finder_runs`)).toHaveLength(0);
    const beat = await t.owner(
      `select 1 from public.telemetry_heartbeats where job = 'open_designs_finder'`
    );
    expect(beat).toHaveLength(1);
  });

  it('runs once every 30 days, counting a person’s run too', async () => {
    await switchFinder(true);
    await t.as(EDITOR, `select public.od_finder_start()`);
    expect(await startRun()).toBeNull();
    await t.owner(
      `update public.open_design_finder_runs set started_at = now() - interval '31 days',
         finished_at = now() - interval '31 days'`
    );
    const id = await startRun();
    expect(id).toEqual(expect.any(String));
    expect(await startRun()).toBeNull();
    const runs = await t.owner<{ started_by: string | null }>(
      `select started_by from public.open_design_finder_runs where id = $1`,
      [id]
    );
    expect(runs).toEqual([{ started_by: null }]);
  });

  it('reads its plan, saves a candidate with no person and finishes, audited', async () => {
    await switchFinder(true);
    const id = (await startRun()) as string;
    const caps = await run<{ p: number }>(`select (public.od_run_caps()).pages_per_run p`);
    expect(caps[0]?.p).toBeGreaterThan(0);
    const sources = await run<{ id: string; label: string }>(
      `select id, label from public.od_run_sources()`
    );
    expect(sources.map((s) => s.label)).toEqual(['Designs']);
    await run(`select public.od_run_source_read($1, $2, 'ok')`, [id, sources[0]?.id]);
    expect(
      await run(`select u from public.od_run_known($1) u`, [['https://example.org/a']])
    ).toEqual([]);
    const said = await run<{ r: string }>(
      `select public.od_run_save($1, 'Cardboard robot', 'Ada Maker', 'https://example.org/a',
         'CC BY 4.0', 'The design page links the licence.', 70) r`,
      [id]
    );
    expect(said[0]?.r).toBe('saved');
    await run(
      `select public.od_run_recheck_save($1, 'od-arm-01', 'https://example.org/arm', 'CC BY 4.0',
         'gone', 'not found')`,
      [id]
    );
    await run(`select public.od_run_finish($1, 1, 3, 1, 0, 0, 2, false)`, [id]);
    const finds = await t.owner<{ found_by: string | null; run_id: string }>(
      `select found_by, run_id from public.open_design_finds`
    );
    expect(finds).toEqual([{ found_by: null, run_id: id }]);
    const flagged = await t.owner(
      `select 1 from public.open_design_rechecks where outcome = 'gone'`
    );
    expect(flagged).toHaveLength(1);
    const audit = await t.owner<{ user_id: string | null; after: Record<string, unknown> }>(
      `select user_id, after from public.audit_log where action = 'opendesigns.finder_scheduled'`
    );
    expect(audit).toEqual([
      {
        user_id: null,
        after: { actor: 'open-designs-finder', saved: 1, sources: 1, pages: 1, cap: false }
      }
    ]);
    const finished = await t.owner<{ finished_at: string | null }>(
      `select finished_at from public.open_design_finder_runs where id = $1`,
      [id]
    );
    expect(finished[0]?.finished_at).not.toBeNull();
  });

  it('can’t continue a person’s run', async () => {
    await switchFinder(true);
    const [{ id } = { id: '' }] = await t.as<{ id: string }>(
      EDITOR,
      `select public.od_finder_start() id`
    );
    await expect(run(`select public.od_run_source_read($1, null, 'ok')`, [id])).rejects.toThrow(
      /no open finder run of yours/
    );
  });

  it('can run its eight wrappers and nothing a signed-out visitor cannot', async () => {
    const only = await t.owner<{ name: string }>(
      `select p.proname name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('od_finder', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute')
       order by 1`
    );
    expect(only.map((a) => a.name)).toEqual(WRAPPERS);
    const tables = await t.owner<{ n: number }>(
      `select count(*)::int n from pg_class c join pg_namespace s on s.oid = c.relnamespace
       where s.nspname = 'public' and c.relkind in ('r', 'v')
         and has_table_privilege('od_finder', c.oid, 'select, insert, update, delete')`
    );
    expect(tables[0]?.n).toBe(0);
    await expect(run(`select public.od_finder_start()`)).rejects.toThrow(/permission denied/);
    await expect(run(`select * from public.open_design_finds`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('refuses anyone else, the funders read’s role and the service role too', async () => {
    await expect(t.as(STRANGER, `select public.od_run_start()`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.service(`select public.od_run_start()`)).rejects.toThrow(
      /permission denied|only the finder/
    );
    await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [
      JSON.stringify({ role: 'fr_collector' })
    ]);
    await t.db.exec('set role fr_collector');
    try {
      await expect(t.db.query(`select public.od_run_start()`)).rejects.toThrow(/permission denied/);
    } finally {
      await t.db.exec('reset role');
      await t.db.query(`select set_config('request.jwt.claims', '', false)`);
    }
    await expect(t.as(STRANGER, `select public.od_finder_start()`)).rejects.toThrow(
      /content editor or owner/
    );
  });
});
