// The load test runner (resilience-security RS-1): plays a scenario's arrival rate against a
// target and reports response times and errors. No dependencies: Node's own fetch. Open model:
// requests start on schedule whether or not earlier ones have answered, as real classrooms do, so
// a slow server shows up as growing response times and errors, not as a politely slower test.
// It refuses the live site: load tests run on staging or a local build only.

import { pick, rateAt, type Scenario, totalSeconds } from './scenarios.ts';

const LIVE_HOSTS = [
  'robotsforall.org.za',
  'robotsforall.co.za',
  'robotsforall.africa',
  'admin.robotsforall.org.za'
];

/** Why a target may not be load tested, or null when it may. */
export function targetProblem(target: string, confirm: string | undefined): string | null {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return 'The target must be a full address, such as https://staging.example.org.';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'Only http and https.';
  const host = url.hostname.toLowerCase();
  if (LIVE_HOSTS.some((h) => host === h || host === `www.${h}`))
    return 'That is the live site. Load tests run on staging or a local build only.';
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!local && confirm !== host)
    return `Set LOAD_CONFIRM=${host} to confirm you may load test this host.`;
  return null;
}

export interface Result {
  path: string;
  status: number; // 0 when the request failed or timed out
  ms: number;
}

export interface Summary {
  scenario: string;
  target: string;
  seconds: number;
  requests: number;
  errors: number;
  error_pct: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  max_ms: number;
  statuses: Record<string, number>;
  slowest: { path: string; p95_ms: number }[];
  passed: boolean;
}

/** The value at percentile `p` (0–100) of sorted numbers. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i] as number;
}

const isError = (r: Result) => r.status === 0 || r.status >= 500 || r.status === 429;

export function summarise(
  scenario: Scenario,
  target: string,
  seconds: number,
  results: Result[]
): Summary {
  const times = results.map((r) => r.ms).sort((a, b) => a - b);
  const errors = results.filter(isError).length;
  const statuses: Record<string, number> = {};
  const byPath = new Map<string, number[]>();
  for (const r of results) {
    const k = r.status === 0 ? 'failed' : String(r.status);
    statuses[k] = (statuses[k] ?? 0) + 1;
    const list = byPath.get(r.path) ?? [];
    list.push(r.ms);
    byPath.set(r.path, list);
  }
  const slowest = [...byPath]
    .map(([path, ms]) => ({
      path,
      p95_ms: percentile(
        [...ms].sort((a, b) => a - b),
        95
      )
    }))
    .sort((a, b) => b.p95_ms - a.p95_ms)
    .slice(0, 5);
  const error_pct = results.length === 0 ? 0 : Math.round((errors / results.length) * 10000) / 100;
  const p95_ms = percentile(times, 95);
  return {
    scenario: scenario.id,
    target,
    seconds,
    requests: results.length,
    errors,
    error_pct,
    p50_ms: percentile(times, 50),
    p95_ms,
    p99_ms: percentile(times, 99),
    max_ms: times[times.length - 1] ?? 0,
    statuses,
    slowest,
    passed:
      results.length > 0 && p95_ms <= scenario.pass.p95_ms && error_pct <= scenario.pass.error_pct
  };
}

export interface RunOptions {
  target: string;
  scenario: Scenario;
  /** Multiplies every stage's rate (0.1 for a gentle first try). */
  scale?: number;
  /** Stops the run after this many seconds, whatever the stages say. */
  maxSeconds?: number;
  timeoutMs?: number;
  /** For tests: the random numbers that pick steps. */
  random?: () => number;
  /** For tests: a stand-in for fetch. */
  fetcher?: typeof fetch;
  /** Ticks per second the scheduler uses. */
  tick?: number;
}

/** Runs the scenario and resolves with every result. */
export async function run(o: RunOptions): Promise<Result[]> {
  const scale = o.scale ?? 1;
  const seconds = Math.min(totalSeconds(o.scenario.stages), o.maxSeconds ?? Infinity);
  const timeoutMs = o.timeoutMs ?? 10000;
  const random = o.random ?? Math.random;
  const fetcher = o.fetcher ?? fetch;
  const tick = o.tick ?? 20;
  const base = o.target.replace(/\/+$/, '');
  const results: Result[] = [];
  const pending: Promise<void>[] = [];
  const started = performance.now();
  let owed = 0;

  const one = async (path: string, method: 'GET' | 'HEAD') => {
    const t0 = performance.now();
    let status = 0;
    try {
      const res = await fetcher(base + path, {
        method,
        redirect: 'manual',
        headers: { 'user-agent': 'robots-for-all-load-test' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      status = res.status;
      // Read the body so the time includes the whole answer, as a phone would wait for it.
      await res.arrayBuffer().catch(() => undefined);
    } catch {
      // A refused connection or a timeout: recorded as status 0.
    }
    results.push({ path, status, ms: Math.round(performance.now() - t0) });
  };

  for (;;) {
    const t = (performance.now() - started) / 1000;
    if (t >= seconds) break;
    owed += (rateAt(o.scenario.stages, t) * scale) / tick;
    while (owed >= 1) {
      owed -= 1;
      const step = pick(o.scenario.mix, random());
      pending.push(one(step.path, step.method ?? 'GET'));
    }
    await new Promise((r) => setTimeout(r, 1000 / tick));
  }
  await Promise.all(pending);
  return results;
}

/** The summary as Markdown, for `docs/test-plan.md` (RS-1: results and the breaking point). */
export function report(s: Summary, scale: number): string {
  const lines = [
    `### Load test: ${s.scenario} (${new Date().toISOString().slice(0, 10)})`,
    '',
    `Target ${s.target}, ${s.seconds} s, rates × ${scale}. **${s.passed ? 'Passed' : 'Did not pass'}.**`,
    '',
    '| Requests | Errors | p50 | p95 | p99 | Slowest |',
    '|---|---|---|---|---|---|',
    `| ${s.requests} | ${s.errors} (${s.error_pct}%) | ${s.p50_ms} ms | ${s.p95_ms} ms | ${s.p99_ms} ms | ${s.max_ms} ms |`,
    '',
    `Answers: ${Object.entries(s.statuses)
      .map(([k, v]) => `${k} × ${v}`)
      .join(', ')}.`,
    '',
    'Slowest paths (p95): ' + s.slowest.map((x) => `${x.path} ${x.p95_ms} ms`).join(', ') + '.'
  ];
  return lines.join('\n');
}
