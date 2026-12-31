// The telemetry job's Cloudflare figures (resilience and security RS-g2b; spec RS-5, RS-21).
// Every five minutes the notify run asks Cloudflare's analytics (GraphQL, read-only token) for
// the site's and Workers' figures and records them with `record_readings`, then the 'telemetry'
// heartbeat (RS-25). Counts only: no addresses, paths or people. Skipped while the owner hasn't
// set the token and ids (docs/deploy.md), so Capacity shows the job has never run.

export interface CloudflareEnv {
  /** A read-only API token: Account Analytics and Zone Analytics, read. */
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_ZONE_ID?: string;
}

export interface Reading {
  metric: string;
  value: number;
}

export const CLOUDFLARE_GRAPHQL = 'https://api.cloudflare.com/client/v4/graphql';

/** The day's Function calls (migration 0576): recorded on its own, see recordCloudflareFigures. */
export const FUNCTION_CALLS = 'cloudflare.function_calls';

const QUERY = `query RfaTelemetry($zone: string!, $account: string!, $day: Date!, $dayAgo: Time!, $hourAgo: Time!, $midnight: Time!) {
  viewer {
    zones(filter: { zoneTag: $zone }) {
      httpRequests1dGroups(limit: 1, filter: { date_geq: $day }) {
        sum { requests bytes }
      }
      firewallEventsAdaptiveGroups(limit: 1, filter: { datetime_geq: $hourAgo }) {
        count
      }
    }
    accounts(filter: { accountTag: $account }) {
      day: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $dayAgo }) {
        sum { errors }
      }
      hour: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $hourAgo }) {
        quantiles { cpuTimeP99 }
      }
      today: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $midnight }) {
        sum { requests }
      }
    }
  }
}`;

export const cloudflareConfigured = (env: CloudflareEnv): boolean =>
  Boolean(env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_ZONE_ID);

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

type Rows = Record<string, unknown>[] | undefined;
const sumOf = (rows: Rows, pick: (row: Record<string, unknown>) => unknown): number | null => {
  if (!Array.isArray(rows)) return null;
  let total = 0;
  for (const row of rows) total += num(pick(row)) ?? 0;
  return total;
};
const maxOf = (rows: Rows, pick: (row: Record<string, unknown>) => unknown): number | null => {
  if (!Array.isArray(rows) || rows.length === 0) return Array.isArray(rows) ? 0 : null;
  return Math.max(...rows.map((row) => num(pick(row)) ?? 0));
};
const field = (o: unknown, key: string): Record<string, unknown> | undefined =>
  o && typeof o === 'object'
    ? ((o as Record<string, unknown>)[key] as Record<string, unknown>)
    : undefined;

/**
 * Cloudflare's answer as readings. A figure Cloudflare didn't give is left out (never a made-up
 * zero), so a changed answer shows as a gap on Capacity rather than a quiet line.
 */
export function cloudflareReadings(body: unknown): Reading[] {
  const viewer = field(field(body, 'data'), 'viewer');
  const zone = (viewer?.['zones'] as Record<string, unknown>[] | undefined)?.[0];
  const account = (viewer?.['accounts'] as Record<string, unknown>[] | undefined)?.[0];
  const http = zone?.['httpRequests1dGroups'] as Rows;
  const out: [string, number | null][] = [
    ['cloudflare.requests', sumOf(http, (r) => field(r, 'sum')?.['requests'])],
    ['cloudflare.bandwidth', sumOf(http, (r) => field(r, 'sum')?.['bytes'])],
    [
      'cloudflare.firewall_events',
      sumOf(zone?.['firewallEventsAdaptiveGroups'] as Rows, (r) => r['count'])
    ],
    [
      'cloudflare.worker_errors',
      sumOf(account?.['day'] as Rows, (r) => field(r, 'sum')?.['errors'])
    ],
    [
      // Workers' and Pages Functions' calls since midnight UTC, when the free plan's 100,000 a
      // day start again (ADR-0032, AP-a3b3: the library check is a Pages Function).
      FUNCTION_CALLS,
      sumOf(account?.['today'] as Rows, (r) => field(r, 'sum')?.['requests'])
    ],
    [
      'cloudflare.worker_cpu_ms',
      // Cloudflare gives microseconds; Capacity's figure is in milliseconds.
      ((v) => (v === null ? null : Math.round(v / 100) / 10))(
        maxOf(account?.['hour'] as Rows, (r) => field(r, 'quantiles')?.['cpuTimeP99'])
      )
    ]
  ];
  return out
    .filter((r): r is [string, number] => r[1] !== null)
    .map(([metric, value]) => ({ metric, value }));
}

/** Asks Cloudflare for the figures. Throws on an error answer (the run tries again in 5 minutes). */
export async function fetchCloudflare(
  env: CloudflareEnv,
  fetchFn: typeof fetch,
  now = new Date()
): Promise<Reading[]> {
  const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const res = await fetchFn(CLOUDFLARE_GRAPHQL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN ?? ''}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        zone: env.CLOUDFLARE_ZONE_ID,
        account: env.CLOUDFLARE_ACCOUNT_ID,
        day: dayAgo.slice(0, 10),
        dayAgo,
        hourAgo,
        midnight: `${now.toISOString().slice(0, 10)}T00:00:00.000Z`
      }
    })
  });
  if (!res.ok) throw new Error(`cloudflare analytics: ${res.status}`);
  const body = (await res.json()) as { errors?: unknown[] | null };
  if (Array.isArray(body.errors) && body.errors.length > 0) {
    throw new Error('cloudflare analytics: the query was refused');
  }
  return cloudflareReadings(body);
}
