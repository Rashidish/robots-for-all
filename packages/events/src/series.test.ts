// Levels that feed the next one (EV-90, EV-SF-d1): the rule for who goes through, and which
// rounds may feed which, as the database (migration 0432) works them out.
import { describe, expect, it } from 'vitest';
import { advanceRule, goingThrough, LIBRARY, mayFeed, type MedalBand, series } from './blocks';

const p = (name: string, category: string, final: number | null, band: MedalBand | null) => ({
  name,
  category,
  final,
  band
});
const names = (s: Set<{ name: string }>) => [...s].map((x) => x.name).sort();

describe('rounds of a series (EV-90)', () => {
  const projects = [
    p('Solar car', '4-6', 90, 'gold'),
    p('Robot arm', '4-6', 72, 'silver'),
    p('Kite', '4-6', 72, 'silver'),
    p('Bridge', '7-9', 65, 'bronze'),
    p('Pump', '7-9', 40, null),
    p('Not judged', '7-9', null, null)
  ];

  it('sends nobody without a rule', () => {
    expect(goingThrough(projects, null).size).toBe(0);
  });

  it('sends every project from a band up', () => {
    expect(names(goingThrough(projects, { by: 'band', band: 'gold' }))).toEqual(['Solar car']);
    expect(names(goingThrough(projects, { by: 'band', band: 'bronze' }))).toEqual([
      'Bridge',
      'Kite',
      'Robot arm',
      'Solar car'
    ]);
  });

  it('sends the top N in each category, ties kept', () => {
    expect(names(goingThrough(projects, { by: 'top', top: 1 }))).toEqual(['Bridge', 'Solar car']);
    expect(names(goingThrough(projects, { by: 'top', top: 2 }))).toEqual([
      'Bridge',
      'Kite',
      'Pump',
      'Robot arm',
      'Solar car'
    ]);
  });

  it('feeds only a higher level', () => {
    expect(mayFeed('school', 'district')).toBe(true);
    expect(mayFeed('school', 'national')).toBe(true);
    expect(mayFeed('district', 'district')).toBe(false);
    expect(mayFeed('regional', 'school')).toBe(false);
  });

  it('checks the rule as the database does', () => {
    expect(advanceRule.safeParse({ by: 'top', top: 3 }).success).toBe(true);
    expect(advanceRule.safeParse({ by: 'top', top: 0 }).success).toBe(false);
    expect(advanceRule.safeParse({ by: 'top', top: 51 }).success).toBe(false);
    expect(advanceRule.safeParse({ by: 'band', band: 'platinum' }).success).toBe(false);
    expect(advanceRule.safeParse({ by: 'luck' }).success).toBe(false);
  });

  it('is a block in the library with its own module', () => {
    expect(LIBRARY).toContain(series);
    expect(series.module).toBe('event_series');
    expect(series.children).toBe(false);
  });
});
