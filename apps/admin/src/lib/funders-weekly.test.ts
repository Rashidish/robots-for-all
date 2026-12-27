// FR-b2c1: the weekly read on its own (funders register §12a).
import { describe, expect, it } from 'vitest';
import { runRpc, weeklyRead } from './funders-weekly';

const ENV = {
  SUPABASE_URL: 'https://db.example.org/',
  SUPABASE_ANON_KEY: 'anon',
  FUNDERS_RUN_KEY: 'run-token'
};

/** A fake Supabase that answers the wrappers, and a feed with one matching item. */
function world(sources = 1) {
  const calls: { name: string; body: unknown; auth: string | null }[] = [];
  const fetched: string[] = [];
  const fetcher = async (input: string, init?: RequestInit) => {
    if (input.startsWith('https://db.example.org/rest/v1/rpc/')) {
      const name = input.slice('https://db.example.org/rest/v1/rpc/'.length);
      const headers = new Headers(init?.headers);
      calls.push({
        name,
        body: JSON.parse(String(init?.body)),
        auth: headers.get('authorization')
      });
      if (name === 'fr_run_plan')
        return Response.json({
          sources: Array.from({ length: sources }, (_, i) => ({
            id: `s${i}`,
            kind: 'feed',
            url: `https://feeds.example.org/f${i}.xml`,
            label: `Feed ${i}`,
            funder_name: null,
            last_checked_at: '2026-12-01T00:00:00Z',
            last_text: null
          })),
          fit_tags: [{ id: 'robotics_kits', keywords: ['robotics'] }],
          kinds: {},
          names: []
        });
      if (name === 'fr_run_unseen')
        return Response.json((init?.body && JSON.parse(String(init.body)).p_keys) ?? []);
      if (name === 'fr_run_inbox_waiting') return Response.json([]);
      return new Response(null, { status: 204 });
    }
    fetched.push(input);
    if (input.endsWith('/robots.txt')) return new Response('', { status: 404 });
    return new Response(
      `<rss><channel><item><title>Ubuntu Robotics Trust opens robotics grants</title>
       <link>https://example.org/grants</link><guid>g1</guid>
       <description>The Ubuntu Robotics Trust funds robotics clubs.</description>
       <pubDate>Mon, 21 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>`,
      { headers: { 'content-type': 'application/rss+xml' } }
    );
  };
  return { calls, fetched, fetcher };
}

describe('the weekly read', () => {
  it('does nothing while the key is unset', async () => {
    const w = world();
    expect(await weeklyRead({ ...ENV, FUNDERS_RUN_KEY: '' }, w.fetcher)).toBeNull();
    expect(w.calls).toEqual([]);
    expect(w.fetched).toEqual([]);
  });

  it('calls only the wrappers with the run token, and records the run', async () => {
    const w = world();
    const r = await weeklyRead(ENV, w.fetcher, new Date('2026-12-28T01:00:00Z'));
    expect(r?.checked).toBe(1);
    expect(w.calls.every((c) => c.name.startsWith('fr_run_'))).toBe(true);
    expect(w.calls.every((c) => c.auth === 'Bearer run-token')).toBe(true);
    // The plan and the inbox choose their own limits.
    expect(w.calls.find((c) => c.name === 'fr_run_plan')?.body).toEqual({});
    expect(w.calls.find((c) => c.name === 'fr_run_inbox_waiting')?.body).toEqual({});
    expect(w.calls.at(-1)).toMatchObject({
      name: 'fr_run_finished',
      body: { p: { checked: 1, problems: 0 } }
    });
  });

  it('reads no more sources than the plan gives (at most ten)', async () => {
    const w = world(10);
    await weeklyRead(ENV, w.fetcher);
    expect(w.fetched.filter((u) => u.endsWith('.xml'))).toHaveLength(10);
  });

  it("refuses any function that isn't a wrapper", async () => {
    const w = world();
    const rpc = runRpc(ENV, w.fetcher);
    await expect(rpc('fr_decide', {})).rejects.toThrow(/can't call fr_decide/);
    expect(w.calls).toEqual([]);
  });

  it('stops when the database refuses', async () => {
    const rpc = runRpc(ENV, async () => new Response('no', { status: 401 }));
    await expect(rpc('fr_collect_plan', {})).rejects.toThrow(/fr_run_plan failed \(401\)/);
  });
});
