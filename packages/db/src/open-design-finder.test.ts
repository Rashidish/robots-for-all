// The open designs finder (migration 0503; open designs OD-15 to OD-18, acceptance 4 and 6): runs
// only while the legal switch open_designs_finder is on, once every 30 days (an owner sooner),
// saves only a licence we may adapt, never a duplicate, at most 20 a run; sources keep their terms.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000012';
const REVIEWER = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

const switchFinder = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_finder', $1)`, [
      'A lawyer confirmed the finder and its sources.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_finder', $1)`, [on]);
};
const start = async (who = EDITOR) =>
  (await t.as<{ id: string }>(who, `select public.od_finder_start() as id`))[0]?.id ?? '';
const save = (run: string, url: string, licence: string | null, who = EDITOR) =>
  t.as<{ r: string }>(
    who,
    `select public.od_finder_save($1, 'Cardboard robot', 'Ada Maker', $2, $3,
       'The design page links the licence.', 50) as r`,
    [run, url, licence]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [EDITOR]: 'editor@example.org',
    [OWNER]: 'owner@example.org',
    [REVIEWER]: 'reviewer@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner'),
       ($3, 'reviewer')`,
    [EDITOR, OWNER, REVIEWER]
  );
});

describe('the open designs finder (migration 0503)', () => {
  it('starts and saves nothing while open_designs_finder is off (acceptance 6)', async () => {
    await expect(start()).rejects.toThrow(/switched off/);
    await switchFinder(true);
    const run = await start();
    await switchFinder(false);
    await expect(save(run, 'https://example.org/a', 'CC BY 4.0')).rejects.toThrow(/switched off/);
    expect(await t.owner(`select 1 from public.open_design_finds`)).toHaveLength(0);
  });

  it('saves no disallowed licence and no duplicate, at most 20 a run (acceptance 4)', async () => {
    await switchFinder(true);
    const run = await start();
    await expect(save(run, 'https://example.org/nd', 'CC BY-ND 4.0')).rejects.toThrow(/OD-3/);
    await expect(save(run, 'https://example.org/none', null)).rejects.toThrow(/OD-3/);
    expect((await save(run, 'https://example.org/a', 'CC BY-NC-SA 4.0'))[0]?.r).toBe('saved');
    expect((await save(run, 'https://www.example.org/a/', 'CC BY 4.0'))[0]?.r).toBe('duplicate');
    for (let i = 1; i < 20; i++)
      expect((await save(run, `https://example.org/d${String(i)}`, 'CC BY 4.0'))[0]?.r).toBe(
        'saved'
      );
    expect((await save(run, 'https://example.org/more', 'CC BY 4.0'))[0]?.r).toBe('full');
    const [f] = await t.owner<{ status: string; run_id: string; rank: number }>(
      `select status, run_id, rank from public.open_design_finds where url = 'https://example.org/a'`
    );
    expect(f).toMatchObject({ status: 'candidate', run_id: run, rank: 50 });
    await t.as(EDITOR, `select public.od_finder_finish($1, 1, 30, 25, 2, 1, 3, false)`, [run]);
    const [r] = await t.as<{ saved: number; duplicates: number; finished_at: string | null }>(
      EDITOR,
      `select saved, duplicates, finished_at from public.od_finder_runs()`
    );
    expect(r).toMatchObject({ saved: 20, duplicates: 2 });
    expect(r?.finished_at).toBeTruthy();
    await expect(save(run, 'https://example.org/late', 'CC BY 4.0')).rejects.toThrow(/no open/);
  });

  it('runs once every 30 days, an owner sooner, and only for content editors and owners', async () => {
    await switchFinder(true);
    await expect(start(REVIEWER)).rejects.toThrow(/content editor or owner/);
    const run = await start();
    await expect(start()).rejects.toThrow(/still going/);
    await t.as(EDITOR, `select public.od_finder_finish($1, 0, 0, 0, 0, 0, 0, false)`, [run]);
    await expect(start()).rejects.toThrow(/once every 30 days/);
    expect(await start(OWNER)).toBeTruthy();
    // Another person's open run can't be written to.
    const theirs = (
      await t.owner<{ id: string }>(
        `select id from public.open_design_finder_runs where finished_at is null`
      )
    )[0]?.id;
    await expect(save(theirs ?? '', 'https://example.org/x', 'CC BY 4.0')).rejects.toThrow(
      /no open/
    );
  });

  it('keeps each source with its terms, and only an owner sets the caps (OD-15, OD-16)', async () => {
    const add = (note: string) =>
      t.as(
        EDITOR,
        `select public.od_source_save(null, 'Designs', 'https://designs.example.org/feed.xml',
           'https://designs.example.org/terms', $1, array['Cardboard', ' robot ', 'x'], true)`,
        [note]
      );
    await expect(add('short')).rejects.toThrow();
    await add('Feeds may be read by anyone; no scraping of pages behind a login.');
    const [s] = await t.as<{ keywords: string[]; terms_url: string }>(
      EDITOR,
      `select keywords, terms_url from public.od_sources()`
    );
    expect(s?.keywords.sort()).toEqual(['cardboard', 'robot']);
    await expect(t.as(EDITOR, `select public.od_finder_set_caps(5, 30)`)).rejects.toThrow(
      /only an owner/
    );
    await t.as(OWNER, `select public.od_finder_set_caps(5, 30)`);
    const [c] = await t.as<{ pages_per_run: number }>(
      EDITOR,
      `select pages_per_run from public.od_finder_caps()`
    );
    expect(c?.pages_per_run).toBe(30);
    await expect(t.anon(`select * from public.od_sources()`)).rejects.toThrow();
  });
});
