import { describe, expect, it } from 'vitest';
import { type Figure, figureWords, formatValue, parseWatermark, usedPct } from './capacity';

const fig = (over: Partial<Figure>): Figure => ({
  metric: 'supabase.db_size',
  source: 'supabase',
  unit: 'bytes',
  about: 'Database size',
  quota: null,
  warning_pct: 80,
  critical_pct: 100,
  security: false,
  value: null,
  at: null,
  level: 'none',
  alert_id: null,
  alert_severity: null,
  acknowledged: false,
  ...over
});

describe('capacity words', () => {
  it('formats each unit', () => {
    expect(formatValue('bytes', 512)).toBe('512 B');
    expect(formatValue('bytes', 1536 * 1024)).toBe('1.5 MB');
    expect(formatValue('ms', 12)).toBe('12 ms');
    expect(formatValue('percent', 40)).toBe('40%');
    expect(formatValue('rand', 12.5)).toMatch(/^R12[.,]5$/);
    expect(formatValue('count', null)).toBe('—');
  });

  it('works out the share of the quota', () => {
    expect(usedPct(80, 100)).toBe(80);
    expect(usedPct(80, null)).toBeNull();
    expect(usedPct(null, 100)).toBeNull();
  });

  it('describes a figure', () => {
    expect(figureWords(fig({}))).toBe('No reading yet');
    expect(figureWords(fig({ value: 1024 }))).toBe('1.0 KB (no quota set)');
    expect(figureWords(fig({ value: 512, quota: 1024 }))).toBe('512 B of 1.0 KB (50%)');
    expect(figureWords(fig({ unit: 'count', security: true, value: 1 }))).toContain('critical');
  });
});

describe('parseWatermark', () => {
  const base = { quota: '500', warning: '80', critical: '100', reason: 'Free plan limit' };
  it('accepts a good form and an empty quota', () => {
    expect(parseWatermark(base, 'count')).toEqual({
      value: { quota: 500, warning: 80, critical: 100, reason: 'Free plan limit' }
    });
    expect(parseWatermark({ ...base, quota: '' }, 'count')).toMatchObject({
      value: { quota: null }
    });
    expect(parseWatermark({ ...base, quota: '12,5' }, 'rand')).toMatchObject({
      value: { quota: 12.5 }
    });
  });
  it('refuses bad values', () => {
    expect(parseWatermark({ ...base, quota: '-1' }, 'count')).toHaveProperty('problem');
    expect(parseWatermark({ ...base, quota: '1.5' }, 'count')).toHaveProperty('problem');
    expect(parseWatermark({ ...base, warning: '0' }, 'count')).toHaveProperty('problem');
    expect(parseWatermark({ ...base, critical: '50' }, 'count')).toHaveProperty('problem');
    expect(parseWatermark({ ...base, reason: 'short' }, 'count')).toHaveProperty('problem');
  });
});
