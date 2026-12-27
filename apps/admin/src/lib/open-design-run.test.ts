// OD-b3: the open designs finder's run on its own (open designs OD-15; migration 0529).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { finderRpc, finderRun } from './open-design-run';
import { FINDER_CRON, FUNDERS_CRON, scheduledJob } from './scheduled';

const ENV = {
  SUPABASE_URL: 'https://db.example.org/',
  SUPABASE_ANON_KEY: 'anon',
  OPEN_DESIGNS_RUN_KEY: 'run-token'
};
const DESIGN = 'https://makers.example.org/cardboard-robot-arm';

/** A fake Supabase that answers the wrappers, a feed with one design, and its CC page. */
function world(due = true) {
  const calls: { name: string; body: Record<string, unknown>; auth: string | null }[] = [];
  const fetched: string[] = [];
  const fetcher = async (input: string, init?: RequestInit) => {
    if (input.startsWith('https://db.example.org/rest/v1/rpc/')) {
      const name = input.slice('https://db.example.org/rest/v1/rpc/'.length);
      calls.push({
        name,
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        auth: new Headers(init?.headers).get('authorization')
      });
      if (name === 'od_run_start')
        return due
          ? Response.json({
              run: 'run-1',
              pages_per_run: 60,
              sources: [
                {
                  id: 's1',
                  label: 'Makers',
                  url: 'https://makers.example.org/feed.xml',
                  keywords: []
                }
              ]
            })
          : new Response('null', { headers: { 'content-type': 'application/json' } });
      if (name === 'od_run_known') return Response.json([]);
      if (name === 'od_run_save') return Response.json('saved');
      return new Response(null, { status: 204 });
    }
    fetched.push(input);
    if (input.endsWith('/robots.txt')) return new Response('', { status: 404 });
    if (input.endsWith('feed.xml'))
      return new Response(
        `<rss><channel><item><title>Cardboard robot arm with a micro:bit</title>
         <link>${DESIGN}</link><guid>g1</guid>
         <description>A low-cost cardboard robot arm.</description></item></channel></rss>`,
        { headers: { 'content-type': 'application/rss+xml' } }
      );
    return new Response(
      `<html><head><meta name="author" content="Ada Maker"></head><body>
       <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></body></html>`,
      { headers: { 'content-type': 'text/html' } }
    );
  };
  return { calls, fetched, fetcher };
}
const noLibrary = async () => [];

describe("the finder's run on its own", () => {
  it('does nothing while the key is unset', async () => {
    const w = world();
    expect(await finderRun({ ...ENV, OPEN_DESIGNS_RUN_KEY: '' }, w.fetcher, noLibrary)).toBeNull();
    expect(w.calls).toEqual([]);
    expect(w.fetched).toEqual([]);
  });

  it('reads nothing when the database says no run is due', async () => {
    const w = world(false);
    let asked = false;
    const r = await finderRun(ENV, w.fetcher, async () => {
      asked = true;
      return [];
    });
    expect(r).toBeNull();
    expect(w.calls.map((c) => c.name)).toEqual(['od_run_start']);
    expect(w.fetched).toEqual([]);
    expect(asked).toBe(false);
  });

  it('calls only the wrappers with the run token, saves the candidate and finishes', async () => {
    const w = world();
    const r = await finderRun(ENV, w.fetcher, noLibrary, new Date('2026-12-28T00:30:00Z'));
    expect(r?.saved).toBe(1);
    expect(w.calls.every((c) => c.name.startsWith('od_run_'))).toBe(true);
    expect(w.calls.every((c) => c.auth === 'Bearer run-token')).toBe(true);
    expect(w.calls.find((c) => c.name === 'od_run_save')?.body).toMatchObject({
      p_run: 'run-1',
      p_url: DESIGN,
      p_licence: 'CC BY-SA 4.0',
      p_maker: 'Ada Maker'
    });
    expect(w.calls.at(-1)).toMatchObject({ name: 'od_run_finish', body: { p_run: 'run-1' } });
  });

  it('rechecks the library designs and never brings one back as a candidate', async () => {
    const w = world();
    const r = await finderRun(ENV, w.fetcher, async () => [
      { id: 'od-robot-arm', url: DESIGN, licence: 'CC BY-SA 4.0' }
    ]);
    expect(r?.saved).toBe(0);
    expect(r?.duplicates).toBe(1);
    expect(w.calls.find((c) => c.name === 'od_run_recheck_save')?.body).toMatchObject({
      p_lesson: 'od-robot-arm',
      p_outcome: 'same'
    });
  });

  it('still runs when the library cannot be read', async () => {
    const w = world();
    const r = await finderRun(ENV, w.fetcher, () => Promise.reject(new Error('no GitHub')));
    expect(r?.saved).toBe(1);
  });

  it('refuses any function that is not a wrapper', async () => {
    const w = world();
    const rpc = finderRpc(ENV, w.fetcher);
    await expect(rpc('od_finder_start', {})).rejects.toThrow(/can't call/);
    await expect(rpc('od_finder_set_caps', {})).rejects.toThrow(/can't call/);
    expect(w.calls).toEqual([]);
  });

  it('stops on a refusal', async () => {
    const fetcher = async () => new Response('denied', { status: 403 });
    await expect(finderRun(ENV, fetcher, noLibrary)).rejects.toThrow(/od_run_start failed/);
  });
});

describe('the cron triggers', () => {
  it('runs each job on its own cron, nothing on another', () => {
    expect(scheduledJob('5 5 * * *', {})).toBeNull();
    // Without keys both jobs do nothing, but each cron starts its own.
    expect(scheduledJob(FUNDERS_CRON, {})).toBeInstanceOf(Promise);
    expect(scheduledJob(FINDER_CRON, {})).toBeInstanceOf(Promise);
  });

  it('are the crons wrangler.jsonc sets', () => {
    const config = readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8');
    const crons = /"crons":\s*\[([^\]]*)\]/.exec(config)?.[1] ?? '';
    expect(crons.split(',').map((c) => c.trim().replace(/"/g, ''))).toEqual([
      FUNDERS_CRON,
      FINDER_CRON
    ]);
  });
});
