import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript module
import { judge, parseRules, summary } from './zap-check.mjs';

const root = join(import.meta.dirname, '..');
const report = (
  alerts: { pluginid: string; alert: string; riskcode: string; count?: string }[]
) => ({
  site: [{ alerts }]
});

describe('ZAP baseline scan check (RS-30)', () => {
  it('fails on a new high-risk finding and lists the rest', () => {
    const r = report([
      { pluginid: '10038', alert: 'CSP header not set', riskcode: '2', count: '3' },
      { pluginid: '40012', alert: 'Cross site scripting', riskcode: '3' }
    ]);
    const out = summary(r, parseRules(''));
    expect(out.failed).toBe(true);
    expect(out.text).toContain('| High | 40012 |');
    expect(out.text).toContain('| Medium | 10038 |');
  });

  it('passes on medium and low findings only', () => {
    const r = report([{ pluginid: '10021', alert: 'X-Content-Type-Options', riskcode: '1' }]);
    expect(summary(r, parseRules('')).failed).toBe(false);
  });

  it('accepts a high-risk finding listed with a reason and a date', () => {
    const rules = parseRules(
      '# comment\n40012\tIGNORE\tXSS: false positive on the search echo (2026-12-18, owner)\n'
    );
    const r = report([{ pluginid: '40012', alert: 'Cross site scripting', riskcode: '3' }]);
    expect(judge(r, rules).failing).toEqual([]);
    expect(summary(r, rules).text).toContain('false positive');
  });

  it('refuses an accepted finding without a reason and a date', () => {
    expect(() => parseRules('40012\tIGNORE\tbecause\n')).toThrow(/reason with a date/);
    expect(() => parseRules('abc\tIGNORE\tx (2026-12-18)\n')).toThrow(/bad line/);
  });

  it('keeps the repository rules file valid', () => {
    expect(() => parseRules(readFileSync(join(root, '.zap/rules.tsv'), 'utf8'))).not.toThrow();
  });

  it('scans the drafts site only, with the scanner pinned to its digest and the report kept 90 days', () => {
    const wf = readFileSync(join(root, '.github/workflows/zap.yml'), 'utf8');
    expect(wf).toMatch(/ghcr\.io\/zaproxy\/zaproxy@sha256:[0-9a-f]{64}/);
    expect(wf).toContain('zap-baseline.py');
    expect(wf).not.toMatch(/zap-full-scan|zap-api-scan/);
    expect(wf).toMatch(/retention-days:\s*90/);
    expect(wf).not.toMatch(
      /admin\.robotsforall|https:\/\/robotsforall\.org\.za|https:\/\/robot-for-all\.pages\.dev/
    );
  });
});
