// OD-b3: the open designs finder on its own every 30 days (open designs OD-15; migration 0533).
import { describe, expect, it } from 'vitest';
import { finderRpc, scheduledFinder } from './open-designs-run';

const ENV = {
  SUPABASE_URL: 'https://db.example.org/',
  SUPABASE_ANON_KEY: 'anon',
  OPEN_DESIGNS_RUN_KEY: 'run-token'
};
const RPC = 'https://db.example.org/rest/v1/rpc/';

/** A fake Supabase that answers the wrappers, and a feed with one cardboard robot design. */
function world(opts: { due?: boolean; sources?: number } = {}) {
  const { due = true, sources = 1 } = opts;
  const calls: { name: string; body: unknown; auth: string | null }[] = [];
  const fetched: string[] = [];
  const fetcher = async (input: string, init?: RequestInit) => {
    if (input.startsWith(RPC)) {
      const name = input.slice(RPC.length);
      calls.push({
        name,
        body: JSON.parse(String(init?.body)),
        auth: new Headers(init?.headers).get('authorization')
      });
      if (name === 'od_run_start') return Response.json(due ? 'run-1' : null);
      if (name === 'od_run_caps') return Response.json({ sources_per_run: 2, pages_per_run: 5 });
      if (name === 'od_run_sources')
        return Response.json(
          Array.from({ length: sources }, (_, i) => ({
            id: `s${String(i)}`,
            label: `Source ${String(i)}`,
            url: `https://designs.example.org/f${String(i)}.xml`,
            keywords: []
          }))
        );
      if (name === 'od_run_known') return Response.json([]);
      if (name === 'od_run_save') return Response.json('saved');
      return new Response(null, { status: 204 });
    }
    fetched.push(input);
    if (input.endsWith('/robots.txt')) return new Response('', { status: 404 });
    if (input.endsWith('.xml'))
      return new Response(
        `<rss><channel><item><title>Cardboard robot arm with a micro:bit</title>
         <link>https://designs.example.org/arm</link><guid>a1</guid>
         <description>A cardboard robot arm, cheap to make.</description></item></channel></rss>`,
        { headers: { 'content-type': 'application/rss+xml' } }
      );
    return new Response(
      `<html><body><h1>Cardboard robot arm</h1>
       <a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
       </body></html>`,
      { headers: { 'content-type': 'text/html' } }
    );
  };
  return { calls, fetched, fetcher };
}

describe('the finder on its own', () => {
  it('does nothing while the key is unset', async () => {
    const w = world();
    expect(await scheduledFinder({ ...ENV, OPEN_DESIGNS_RUN_KEY: '' }, w.fetcher)).toBeNull();
    expect(w.calls).toEqual([]);
    expect(w.fetched).toEqual([]);
  });

  it('reads nothing when no run is due', async () => {
    const w = world({ due: false });
    const designs = async () => {
      throw new Error('not read');
    };
    expect(await scheduledFinder(ENV, w.fetcher, designs)).toBeNull();
    expect(w.calls.map((c) => c.name)).toEqual(['od_run_start']);
    expect(w.fetched).toEqual([]);
  });

  it('runs the finder through the wrappers only, with the run token', async () => {
    const w = world({ sources: 3 });
    const designs = async () => [
      { id: 'od-arm-01', url: 'https://library.example.org/arm', licence: 'CC BY 4.0' }
    ];
    const result = await scheduledFinder(ENV, w.fetcher, designs);
    expect(result?.saved).toBe(1);
    expect(result?.rechecked).toBe(1);
    // The owner's cap: at most two sources a run.
    expect(result?.sources).toBe(2);
    const names = new Set(w.calls.map((c) => c.name));
    expect([...names].every((n) => n.startsWith('od_run_'))).toBe(true);
    expect(w.calls.map((c) => c.name).at(-1)).toBe('od_run_finish');
    expect(w.calls.every((c) => c.auth === 'Bearer run-token')).toBe(true);
    const save = w.calls.find((c) => c.name === 'od_run_save');
    expect(save?.body).toMatchObject({
      p_run: 'run-1',
      p_url: 'https://designs.example.org/arm',
      p_licence: 'CC BY 4.0'
    });
  });

  it('refuses any other function', async () => {
    const w = world();
    const rpc = finderRpc(ENV, w.fetcher);
    await expect(rpc('od_finder_start', {})).rejects.toThrow(/can't call/);
    await expect(rpc('fr_run_plan', {})).rejects.toThrow(/can't call/);
    expect(w.calls).toEqual([]);
  });

  it('stops on a refusal', async () => {
    const fetcher = async () => new Response('no', { status: 401 });
    await expect(scheduledFinder(ENV, fetcher)).rejects.toThrow(/od_run_start failed \(401\)/);
  });
});
