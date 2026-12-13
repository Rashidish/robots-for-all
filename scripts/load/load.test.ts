import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { percentile, report, run, summarise, targetProblem } from './runner.ts';
import {
  pick,
  rateAt,
  rateFor,
  SCENARIO_BY_ID,
  SCENARIOS,
  type Scenario,
  totalSeconds
} from './scenarios.ts';

describe('targets', () => {
  it('refuses the live site and its other names', () => {
    for (const t of [
      'https://robotsforall.org.za',
      'https://www.robotsforall.org.za/',
      'https://robotsforall.co.za',
      'https://robotsforall.africa',
      'https://admin.robotsforall.org.za'
    ])
      expect(targetProblem(t, 'robotsforall.org.za')).toMatch(/live site/);
  });
  it('needs a confirm for any other host, but not for a local build', () => {
    expect(targetProblem('https://staging.example.org', undefined)).toMatch(/LOAD_CONFIRM/);
    expect(targetProblem('https://staging.example.org', 'staging.example.org')).toBeNull();
    expect(targetProblem('http://localhost:4321', undefined)).toBeNull();
    expect(targetProblem('not a url', undefined)).toMatch(/full address/);
    expect(targetProblem('ftp://localhost', undefined)).toMatch(/http/);
  });
});

describe('scenarios', () => {
  it('turns people online into a request rate', () => {
    expect(rateFor(5000)).toBeCloseTo(166.7, 1);
    expect(rateFor(0)).toBe(0);
  });
  it('follows the stages in straight lines', () => {
    const stages = [
      { seconds: 10, rate: 10 },
      { seconds: 10, rate: 10 },
      { seconds: 10, rate: 0 }
    ];
    expect(rateAt(stages, 0)).toBe(0);
    expect(rateAt(stages, 5)).toBe(5);
    expect(rateAt(stages, 15)).toBe(10);
    expect(rateAt(stages, 25)).toBe(5);
    expect(rateAt(stages, 31)).toBe(0);
    expect(totalSeconds(stages)).toBe(30);
    expect(
      rateAt(
        [
          { seconds: 0, rate: 5 },
          { seconds: 10, rate: 5 }
        ],
        0
      )
    ).toBe(5);
  });
  it('picks by weight', () => {
    const mix = [
      { path: '/a', weight: 1 },
      { path: '/b', weight: 3 }
    ];
    expect(pick(mix, 0).path).toBe('/a');
    expect(pick(mix, 0.24).path).toBe('/a');
    expect(pick(mix, 0.26).path).toBe('/b');
    expect(pick(mix, 0.999).path).toBe('/b');
  });
  it('has the school, term-start, competition and parent shapes, each with a pass mark', () => {
    for (const id of ['school-morning', 'term-start', 'competition-day', 'parent-batch'])
      expect(SCENARIO_BY_ID.has(id)).toBe(true);
    for (const s of SCENARIOS) {
      expect(s.mix.length).toBeGreaterThan(0);
      for (const m of s.mix) expect(m.path.startsWith('/')).toBe(true);
      expect(s.pass.p95_ms).toBeGreaterThan(0);
    }
    // The school morning reaches the §2 peak of 5,000 online.
    const peak = Math.max(
      ...(SCENARIO_BY_ID.get('school-morning')?.stages ?? []).map((x) => x.rate)
    );
    expect(peak).toBeCloseTo(rateFor(5000), 1);
  });
});

describe('results', () => {
  it('works out percentiles', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 50)).toBe(50);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile(xs, 99)).toBe(99);
    expect(percentile([], 95)).toBe(0);
  });
  it('counts 5xx, 429 and failures as errors, and fails over the pass mark', () => {
    const s = SCENARIO_BY_ID.get('smoke') as Scenario;
    const ok = Array.from({ length: 98 }, () => ({ path: '/', status: 200, ms: 50 }));
    const sum = summarise(s, 'http://localhost', 60, [
      ...ok,
      { path: '/x', status: 503, ms: 20 },
      { path: '/y', status: 0, ms: 10000 }
    ]);
    expect(sum.errors).toBe(2);
    expect(sum.error_pct).toBe(2);
    expect(sum.passed).toBe(false);
    expect(sum.statuses).toEqual({ '200': 98, '503': 1, failed: 1 });
    expect(sum.slowest[0]?.path).toBe('/y');
    expect(report(sum, 1)).toContain('Did not pass');
    expect(summarise(s, 'http://localhost', 60, ok).passed).toBe(true);
    expect(summarise(s, 'http://localhost', 60, []).passed).toBe(false);
  });
});

describe('a short run against a local server', () => {
  let server: Server;
  let base = '';
  const seen: string[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push(req.url ?? '');
      res.statusCode = req.url === '/broken' ? 503 : 200;
      res.end('ok');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('sends about the scheduled number of requests and records each answer', async () => {
    const scenario: Scenario = {
      id: 't',
      about: 'test',
      stages: [{ seconds: 1, rate: 40 }],
      mix: [
        { path: '/fine', weight: 3 },
        { path: '/broken', weight: 1 }
      ],
      pass: { p95_ms: 1000, error_pct: 1 }
    };
    const results = await run({ target: base + '/', scenario, tick: 50 });
    // A ramp from 0 to 40 per second over one second: about 20 requests.
    expect(results.length).toBeGreaterThan(10);
    expect(results.length).toBeLessThan(30);
    expect(seen.length).toBe(results.length);
    expect(results.some((r) => r.status === 503)).toBe(true);
    expect(results.every((r) => r.status === 200 || r.status === 503)).toBe(true);
    const sum = summarise(scenario, base, 1, results);
    expect(sum.errors).toBe(results.filter((r) => r.path === '/broken').length);
  });

  it('records a refused connection as a failure, not a crash', async () => {
    const scenario: Scenario = {
      id: 't',
      about: 'test',
      stages: [{ seconds: 0.3, rate: 30 }],
      mix: [{ path: '/', weight: 1 }],
      pass: { p95_ms: 1000, error_pct: 1 }
    };
    const results = await run({
      target: 'http://127.0.0.1:1',
      scenario,
      tick: 50,
      timeoutMs: 500
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.status === 0)).toBe(true);
  });
});
