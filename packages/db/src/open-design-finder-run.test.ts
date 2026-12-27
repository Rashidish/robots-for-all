// Open designs OD-b3 (migration 0529; open designs OD-15, funders register §12a option 1): the
// finder's run on its own role, od_finder, runs only its six wrappers; a run starts only when one
// is due (the switch on, 30 days since the last); what it saves has no person; its heartbeat and
// audit rows are recorded; nobody else can use the wrappers.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const OWNER = '00000000-0000-4000-8000-000000000012';
const EDITOR = '00000000-0000-4000-8000-000000000011';
const WRAPPERS = [
  'od_run_finish',
  'od_run_known',
  'od_run_recheck_save',
  'od_run_save',
  'od_run_source_read',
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
interface Started {
  run: string;
  pages_per_run: number;
  sources: { id: string; label: string }[];
}
const startRun = async () =>
  (await run<{ p: Started | null }>(`select public.od_run_start() p`))[0]?.p ?? null;
const finish = (id: string) =>
  run(`select public.od_run_finish($1, 1, 3, 1, 0, 0, 2, false)`, [id]);

beforeEach(async () => {
  t = await TestDb.create({ [OWNER]: 'owner@example.org', [EDITOR]: 'editor@example.org' });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'content_editor')`,
    [OWNER, EDITOR]
  );
  await t.as(
    EDITOR,
    `select public.od_source_save(null, 'Makers', 'https://makers.example.org/feed.xml',
       'https://makers.example.org/terms', 'Feeds may be read by anyone.', '{}', true)`
  );
  await t.as(
    EDITOR,
    `select public.od_source_save(null, 'Old site', 'https://old.example.org/feed.xml',
       'https://old.example.org/terms', 'Feeds may be read by anyone.', '{}', false)`
  );
});

describe("the finder's run on its own (migration 0529)", () => {
  it('starts nothing while open_designs_finder is off (acceptance 6)', async () => {
    expect(await startRun()).toBeNull();
    expect(await t.owner(`select 1 from public.open_design_finder_runs`)).toHaveLength(0);
  });

  it('starts a run with the sources switched on, and saves with no person, audited', async () => {
    await switchFinder(true);
    const p = await startRun();
    expect(p?.sources.map((s) => s.label)).toEqual(['Makers']);
    expect(p?.pages_per_run).toBe(60);
    const id = p?.run as string;
    await run(`select public.od_run_source_read($1, $2, 'ok')`, [id, p?.sources[0]?.id]);
    expect(
      await run<{ u: string }>(`select u from public.od_run_known($1) u`, [
        ['https://example.org/a']
      ])
    ).toEqual([]);
    const said = await run<{ r: string }>(
      `select public.od_run_save($1, 'Cardboard robot', 'Ada Maker', 'https://example.org/a',
         'CC BY 4.0', 'The design page links the licence.', 70) r`,
      [id]
    );
    expect(said[0]?.r).toBe('saved');
    await run(
      `select public.od_run_recheck_save($1, 'od-arm', 'https://example.org/arm', 'CC BY 4.0',
         'gone', 'the page answered 404')`,
      [id]
    );
    await finish(id);
    const runs = await t.owner<{ started_by: string | null; finished: boolean; saved: number }>(
      `select started_by, finished_at is not null finished, saved
         from public.open_design_finder_runs`
    );
    expect(runs).toEqual([{ started_by: null, finished: true, saved: 1 }]);
    const finds = await t.owner<{ found_by: string | null; status: string }>(
      `select found_by, status from public.open_design_finds`
    );
    expect(finds).toEqual([{ found_by: null, status: 'candidate' }]);
    const audit = await t.owner<{ user_id: string | null; after: Record<string, unknown> }>(
      `select user_id, after from public.audit_log where action = 'opendesigns.finder_run'
        order by id`
    );
    expect(audit.map((a) => a.after.step)).toEqual(['start', 'finish']);
    expect(audit.every((a) => a.user_id === null)).toBe(true);
    expect(audit[1]?.after).toMatchObject({ actor: 'open-designs-finder-run', saved: 1 });
    const beat = await t.owner(
      `select 1 from public.telemetry_heartbeats where job = 'open_designs_finder'`
    );
    expect(beat).toHaveLength(1);
  });

  it('runs every 30 days and never sooner, a button run counting', async () => {
    await switchFinder(true);
    const first = await startRun();
    expect(first).not.toBeNull();
    // A run going: nothing new.
    expect(await startRun()).toBeNull();
    await finish(first?.run as string);
    expect(await startRun()).toBeNull();
    // Thirty days on, a run is due.
    await t.owner(
      `update public.open_design_finder_runs set started_at = now() - interval '30 days 1 minute'`
    );
    const second = await startRun();
    expect(second).not.toBeNull();
    await finish(second?.run as string);
    // An owner's button run counts as the last run.
    await t.owner(
      `update public.open_design_finder_runs set started_at = now() - interval '31 days'`
    );
    const mine = await t.as<{ id: string }>(OWNER, `select public.od_finder_start() id`);
    await t.as(OWNER, `select public.od_finder_finish($1, 0, 0, 0, 0, 0, 0, false)`, [mine[0]?.id]);
    expect(await startRun()).toBeNull();
  });

  it("can't use a person's run, and a person can't use the run's", async () => {
    await switchFinder(true);
    const mine = await t.as<{ id: string }>(EDITOR, `select public.od_finder_start() id`);
    await expect(
      run(
        `select public.od_run_save($1, 'Robot', 'Ada', 'https://example.org/b', 'CC BY 4.0',
           'The design page links the licence.', 50)`,
        [mine[0]?.id]
      )
    ).rejects.toThrow(/no open finder run/);
    await t.owner(
      `update public.open_design_finder_runs set started_at = now() - interval '31 days',
         finished_at = now()`
    );
    const p = await startRun();
    await expect(
      t.as(
        EDITOR,
        `select public.od_finder_save($1, 'Robot', 'Ada', 'https://example.org/c', 'CC BY 4.0',
           'The design page links the licence.', 50)`,
        [p?.run]
      )
    ).rejects.toThrow(/no open finder run/);
  });

  it('can run its six wrappers and nothing a signed-out visitor cannot', async () => {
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

  it('refuses anyone else, even someone who can run functions', async () => {
    await expect(t.as(EDITOR, `select public.od_run_start()`)).rejects.toThrow(/permission denied/);
    await expect(t.service(`select public.od_run_start()`)).rejects.toThrow(
      /permission denied|only the finder/
    );
    // The funders register's role can't pass the open designs check either.
    await expect(
      t.db.query(`select 1`).then(async () => {
        await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [
          JSON.stringify({ role: 'fr_collector' })
        ]);
        await t.db.exec('set role fr_collector');
        try {
          return await t.db.query(`select public.od_run_start()`);
        } finally {
          await t.db.exec('reset role');
          await t.db.query(`select set_config('request.jwt.claims', '', false)`);
        }
      })
    ).rejects.toThrow(/permission denied/);
  });
});
