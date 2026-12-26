// The open designs finder (migration 0499; open designs OD-15 to OD-18, OD-20, acceptance 4 and 6):
// a run every 30 days behind the legal switch open_designs_finder, sources used only once their
// terms are recorded, only allowed licences, no duplicates, nothing off-topic, at most 20 ranked
// candidates, and a recheck of adapted finds.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

interface Start {
  run_id: string | null;
  cap_cents: number | null;
  keywords: string[] | null;
  sources: { id: string; access: string }[] | null;
  recheck: { id: string; url: string; licence: string }[] | null;
}

const start = async () => (await t.service<Start>(`select * from public.od_finder_start()`))[0];
const finish = (run: string, candidates: unknown[], recheck: unknown[] = [], cost = 120) =>
  t.service(`select public.od_finder_finish($1, $2::jsonb, $3::jsonb, $4, null)`, [
    run,
    JSON.stringify(candidates),
    JSON.stringify(recheck),
    cost
  ]);
const switchFinder = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_finder', $1)`, [
      'A lawyer confirmed the finder and the terms of each source in use.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_finder', $1)`, [on]);
};
const useThingiverse = () =>
  t.as(
    OWNER,
    `select public.od_source_set('thingiverse', 'api', 'https://www.thingiverse.com/legal/api',
       'The API may be used to search and link to things; licence read from the API.',
       current_date, true)`
  );
const card = (n: number, extra: Record<string, unknown> = {}) => ({
  source: 'thingiverse',
  title: `Cardboard robot arm ${String(n)}`,
  maker: 'A Maker',
  url: `https://www.thingiverse.com/thing:${String(1000 + n)}`,
  licence: 'CC BY-NC-SA 4.0',
  evidence: 'Licence field of the Thingiverse API for this thing.',
  summary: 'A cardboard arm with one servo.',
  ...extra
});

beforeEach(async () => {
  t = await TestDb.create({ [EDITOR]: 'editor@example.org', [OWNER]: 'owner@example.org' });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner')`,
    [EDITOR, OWNER]
  );
});

describe('the open designs finder (migration 0499)', () => {
  it('starts nothing while open_designs_finder is off, and closes an open run (acceptance 6)', async () => {
    await useThingiverse();
    expect((await start())?.run_id).toBeNull();
    await switchFinder(true);
    const run = (await start())?.run_id ?? '';
    expect(run).not.toBe('');
    await switchFinder(false);
    expect((await start())?.run_id).toBeNull();
    // Handing in after the switch went off saves nothing.
    await finish(run, [card(1)]);
    expect(await t.owner(`select status from public.open_design_finder_runs`)).toEqual([
      { status: 'switched_off' }
    ]);
    expect(await t.owner(`select count(*)::int as n from public.open_design_finds`)).toEqual([
      { n: 0 }
    ]);
  });

  it('uses a source only once an owner records its terms', async () => {
    await switchFinder(true);
    expect((await start())?.run_id).toBeNull();
    await expect(
      t.as(EDITOR, `select public.od_source_set('github', 'api', null, null, null, false)`)
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(OWNER, `select public.od_source_set('github', 'api', null, null, null, true)`)
    ).rejects.toThrow(/record the terms/);
    await useThingiverse();
    const s = await start();
    expect(s?.sources).toEqual([{ id: 'thingiverse', access: 'api' }]);
    expect(s?.cap_cents).toBe(500);
    expect(s?.keywords).toContain('cardboard robot');
  });

  it('runs every 30 days; a failed run is tried again the next day', async () => {
    await switchFinder(true);
    await useThingiverse();
    const run = (await start())?.run_id ?? '';
    expect((await start())?.run_id).toBeNull();
    await finish(run, []);
    expect((await start())?.run_id).toBeNull();
    await t.owner(
      `update public.open_design_finder_runs set started_at = now() - interval '31 days'`
    );
    const next = (await start())?.run_id ?? '';
    expect(next).not.toBe('');
    await t.service(`select public.od_finder_finish($1, '[]', '[]', 0, 'source')`, [next]);
    expect((await start())?.run_id).toBeNull();
    await t.owner(
      `update public.open_design_finder_runs set started_at = now() - interval '25 hours'
        where id = $1`,
      [next]
    );
    expect((await start())?.run_id).not.toBeNull();
  });

  it('saves no disallowed licence, no duplicate and nothing off-topic (acceptance 4)', async () => {
    await switchFinder(true);
    await useThingiverse();
    await t.as(
      EDITOR,
      `select public.od_find_add('Cardboard walker', 'B Maker',
         'https://www.thingiverse.com/thing:9', 'CC BY 4.0', null,
         'Licence shown on the thing page.', current_date, null)`
    );
    const run = (await start())?.run_id ?? '';
    await finish(run, [
      card(1),
      card(2, { licence: 'CC BY-ND 4.0' }),
      card(3, { licence: 'GPL-3.0' }),
      card(4, { licence: null }),
      card(5, { evidence: '' }),
      // The same link as a find already in the register (www., case, end slash and query).
      card(6, { url: 'https://THINGIVERSE.com/thing:9/?ref=search' }),
      // Twice in the run.
      card(7, { url: 'https://www.thingiverse.com/thing:1001#files' }),
      card(8, { title: 'Cardboard dollhouse', summary: 'A pretty house for dolls.' }),
      card(9, { source: 'printables' })
    ]);
    const saved = await t.owner<{ title: string; source_id: string; run_id: string }>(
      `select title, source_id, run_id from public.open_design_finds where run_id is not null`
    );
    expect(saved).toEqual([
      { title: 'Cardboard robot arm 1', source_id: 'thingiverse', run_id: run }
    ]);
    expect(
      await t.owner(
        `select seen, saved, skipped_licence, skipped_duplicate, skipped_off_topic, status
           from public.open_design_finder_runs`
      )
    ).toEqual([
      {
        seen: 9,
        saved: 1,
        skipped_licence: 4,
        skipped_duplicate: 2,
        skipped_off_topic: 2,
        status: 'done'
      }
    ]);
  });

  it('keeps the 20 best ranked candidates', async () => {
    await switchFinder(true);
    await useThingiverse();
    const run = (await start())?.run_id ?? '';
    const cards = Array.from({ length: 24 }, (_, i) =>
      card(
        i,
        i === 23
          ? { title: 'Recycled cardboard robot', summary: 'micro:bit, servo, straws' }
          : { title: `Wooden robot ${String(i)}`, summary: 'A plywood robot with a motor.' }
      )
    );
    await finish(run, cards, [], 700);
    const rows = await t.owner<{ title: string; rank: number }>(
      `select title, rank from public.open_design_finds order by rank desc, title`
    );
    expect(rows).toHaveLength(20);
    expect(rows[0]).toEqual({ title: 'Recycled cardboard robot', rank: 10 });
    expect(
      await t.owner(
        `select saved, skipped_over_limit, over_cap from public.open_design_finder_runs`
      )
    ).toEqual([{ saved: 20, skipped_over_limit: 4, over_cap: true }]);
  });

  it('rechecks adapted finds and flags changes for a person (OD-20)', async () => {
    const [f] = await t.as<{ id: string }>(
      EDITOR,
      `select public.od_find_add('Cardboard walker', 'B Maker', 'https://example.org/walker',
         'CC BY 4.0', null, 'Licence shown on the page.', current_date, null) as id`
    );
    const id = f?.id ?? '';
    await t.as(EDITOR, `select public.od_find_move($1, 'accepted', null, null, null, null)`, [id]);
    await t.as(
      EDITOR,
      `select public.od_find_move($1, 'adapted', null, null, 'p1-walker-01',
         'Rebuilt on a micro:bit with an SG90.')`,
      [id]
    );
    await switchFinder(true);
    await useThingiverse();
    const s = await start();
    expect(s?.recheck).toEqual([{ id, url: 'https://example.org/walker', licence: 'CC BY 4.0' }]);
    await finish(s?.run_id ?? '', [], [{ id, state: 'licence', seen: 'All rights reserved' }]);
    const [find] = await t.as<{ recheck: string; recheck_seen: string }>(
      EDITOR,
      `select recheck, recheck_seen from public.od_finds()`
    );
    expect(find).toEqual(
      expect.objectContaining({ recheck: 'licence_changed', recheck_seen: 'All rights reserved' })
    );
    await t.as(EDITOR, `select public.od_recheck_clear($1)`, [id]);
    await expect(t.as(EDITOR, `select public.od_recheck_clear($1)`, [id])).rejects.toThrow(
      /no recheck flag/
    );
  });

  it('only an owner sets the cap, the target and the keywords; people never start a run', async () => {
    await expect(
      t.as(EDITOR, `select public.od_finder_settings(100, 5, array['cardboard robot'])`)
    ).rejects.toThrow(/owner/);
    await t.as(OWNER, `select public.od_finder_settings(100, 3, array['cardboard robot', 'x'])`);
    const [s] = await t.as<{ run_cap_cents: number; month_target: number; keywords: string[] }>(
      EDITOR,
      `select run_cap_cents, month_target, keywords from public.od_finder_status()`
    );
    expect(s).toEqual({ run_cap_cents: 100, month_target: 3, keywords: ['cardboard robot'] });
    await expect(t.as(OWNER, `select * from public.od_finder_start()`)).rejects.toThrow(
      /permission denied/
    );
  });
});
