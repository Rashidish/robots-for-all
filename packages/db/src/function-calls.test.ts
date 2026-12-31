// Access tiers AP-a3b3 (migration 0576, ADR-0032): the day's Workers and Pages Function calls,
// against the free plan's 100,000 a day, warn the owners at 80% and alert at 100%.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;
const read = (value: number) =>
  t
    .service<{ level: string }>(
      `select public.record_reading('cloudflare.function_calls', $1) as level`,
      [value]
    )
    .then((r) => r[0]?.level);

beforeEach(async () => {
  t = await TestDb.create({});
});

describe("the day's Function calls (AP-a3b3)", () => {
  it('has the free plan as its quota', async () => {
    const [m] = await t.owner<{ quota: string; warning_pct: string }>(
      `select quota, warning_pct from public.telemetry_metrics where id = 'cloudflare.function_calls'`
    );
    expect(Number(m?.quota)).toBe(100000);
    expect(Number(m?.warning_pct)).toBe(80);
  });

  it('warns at 80,000, alerts at 100,000 and clears when the day starts again', async () => {
    expect(await read(79_999)).toBe('none');
    expect(await read(80_000)).toBe('warning');
    expect(await read(100_000)).toBe('critical');
    expect(await read(12)).toBe('none');
    const open = await t.owner(
      `select id from public.telemetry_alerts where metric = 'cloudflare.function_calls' and cleared_at is null`
    );
    expect(open).toEqual([]);
  });
});
