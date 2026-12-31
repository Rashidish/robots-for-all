// The telemetry job's Cloudflare figures (RS-g2b): Cloudflare's answer as readings, nothing made
// up, and nothing at all (no call, no heartbeat) until the owner sets the token and ids.
import { describe, expect, it } from 'vitest';
import { CLOUDFLARE_GRAPHQL, cloudflareReadings, fetchCloudflare } from './cloudflare';
import { type Env, recordCloudflareFigures } from './handler';

const ANSWER = {
  data: {
    viewer: {
      zones: [
        {
          httpRequests1dGroups: [
            { sum: { requests: 1200, bytes: 50_000 } },
            { sum: { requests: 300, bytes: 10_000 } }
          ],
          firewallEventsAdaptiveGroups: [{ count: 7 }]
        }
      ],
      accounts: [
        {
          day: [{ sum: { errors: 2 } }, { sum: { errors: 1 } }],
          hour: [{ quantiles: { cpuTimeP99: 4_250 } }, { quantiles: { cpuTimeP99: 12_340 } }]
        }
      ]
    }
  },
  errors: null
};

const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_SERVICE_KEY: 'service',
  CLOUDFLARE_API_TOKEN: 'read-only',
  CLOUDFLARE_ACCOUNT_ID: 'acc',
  CLOUDFLARE_ZONE_ID: 'zone'
} as Env;

function fakeFetch(answer: unknown, status = 200) {
  const calls: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      auth: new Headers(init?.headers).get('authorization')
    });
    if (url === CLOUDFLARE_GRAPHQL) return new Response(JSON.stringify(answer), { status });
    return new Response(url.endsWith('/record_readings') ? '5' : '', { status: 200 });
  }) as typeof fetch;
  return { calls, fetchFn };
}

describe('telemetry from Cloudflare (RS-g2b)', () => {
  it("turns Cloudflare's answer into readings, CPU time in milliseconds", () => {
    expect(cloudflareReadings(ANSWER)).toEqual([
      { metric: 'cloudflare.requests', value: 1500 },
      { metric: 'cloudflare.bandwidth', value: 60_000 },
      { metric: 'cloudflare.firewall_events', value: 7 },
      { metric: 'cloudflare.worker_errors', value: 3 },
      { metric: 'cloudflare.worker_cpu_ms', value: 12.3 }
    ]);
  });

  it('leaves out what Cloudflare did not give, never a made-up zero', () => {
    expect(cloudflareReadings({ data: { viewer: { zones: [{}], accounts: [] } } })).toEqual([]);
    expect(cloudflareReadings(null)).toEqual([]);
  });

  it('asks with the read-only token for the last hour and day, and refuses an error answer', async () => {
    const ok = fakeFetch(ANSWER);
    const now = new Date('2026-12-16T10:00:00Z');
    await fetchCloudflare(env, ok.fetchFn, now);
    expect(ok.calls[0]?.auth).toBe('Bearer read-only');
    expect(ok.calls[0]?.body['variables']).toEqual({
      zone: 'zone',
      account: 'acc',
      day: '2026-12-15',
      dayAgo: '2026-12-15T10:00:00.000Z',
      hourAgo: '2026-12-16T09:00:00.000Z',
      midnight: '2026-12-16T00:00:00.000Z'
    });
    await expect(
      fetchCloudflare(env, fakeFetch({ data: null, errors: [{ message: 'no' }] }).fetchFn)
    ).rejects.toThrow(/refused/);
    await expect(fetchCloudflare(env, fakeFetch({}, 403).fetchFn)).rejects.toThrow(/403/);
  });

  it("reads the day's Function calls since midnight UTC (ADR-0032, AP-a3b3)", () => {
    const today = {
      data: {
        viewer: {
          zones: [],
          accounts: [{ today: [{ sum: { requests: 61_000 } }, { sum: { requests: 400 } }] }]
        }
      }
    };
    expect(cloudflareReadings(today)).toEqual([
      { metric: 'cloudflare.function_calls', value: 61_400 }
    ]);
  });

  it('records the Function calls on their own, so a refusal of them loses nothing else', async () => {
    const calls: string[] = [];
    const answer = structuredClone(ANSWER) as {
      data: { viewer: { accounts: Record<string, unknown>[] } };
    };
    const account = answer.data.viewer.accounts[0];
    if (account) account['today'] = [{ sum: { requests: 9 } }];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      const body = String(init?.body ?? '');
      calls.push(body.includes('function_calls') ? 'calls' : (url.split('/').pop() ?? url));
      if (url === CLOUDFLARE_GRAPHQL) return new Response(JSON.stringify(answer));
      if (body.includes('function_calls')) return new Response('no such figure', { status: 400 });
      return new Response(url.endsWith('/record_readings') ? '5' : '', { status: 200 });
    }) as typeof fetch;
    expect(await recordCloudflareFigures(env, { fetch: fetchFn })).toBe(5);
    expect(calls).toEqual(['graphql', 'record_readings', 'calls', 'telemetry_heartbeat']);
  });

  it('records the readings and the telemetry heartbeat; nothing until the token is set', async () => {
    const run = fakeFetch(ANSWER);
    expect(await recordCloudflareFigures(env, { fetch: run.fetchFn })).toBe(5);
    expect(run.calls.map((c) => c.url)).toEqual([
      CLOUDFLARE_GRAPHQL,
      'https://db.example/rest/v1/rpc/record_readings',
      'https://db.example/rest/v1/rpc/telemetry_heartbeat'
    ]);
    expect(run.calls[2]?.body).toEqual({ p_job: 'telemetry' });

    const none = fakeFetch(ANSWER);
    const unset: Env = { ...env, CLOUDFLARE_API_TOKEN: '' };
    expect(await recordCloudflareFigures(unset, { fetch: none.fetchFn })).toBe(0);
    expect(none.calls).toEqual([]);
  });
});
