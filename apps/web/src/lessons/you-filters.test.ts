import { describe, expect, it } from 'vitest';
import {
  NO_FILTERS,
  costBands,
  kitNeeded,
  loadKit,
  saveKit,
  timeBand,
  youMatches,
  type YouFacts
} from './you-filters';

const facts = (over: Partial<YouFacts> = {}): YouFacts => ({
  interests: ['animals'],
  time: 'short',
  kit: 'cardboard',
  costs: ['free', 'under50', 'under200'],
  ...over
});

describe('For You filters (LW-12, LW-13)', () => {
  it('bands time, kit and cost', () => {
    expect([15, 16, 60, 61].map(timeBand)).toEqual(['short', 'lesson', 'lesson', 'weekend']);
    expect(kitNeeded({ hardware: 'none' })).toBe('cardboard');
    expect(kitNeeded({ hardware: 'none', starter_program: 'blink' })).toBe('phone');
    expect(kitNeeded({ hardware: 'none', world: 'maze' })).toBe('phone');
    expect(kitNeeded({ hardware: 'microbit' })).toBe('microbit');
    expect(kitNeeded({ hardware: 'microbit-motor' })).toBe('motor');
    expect(costBands(0)).toEqual(['free', 'under50', 'under200']);
    expect(costBands(49)).toEqual(['under50', 'under200']);
    expect(costBands(199)).toEqual(['under200']);
    expect(costBands(200)).toEqual([]);
  });

  it('combines filters; less kit and less time fit more', () => {
    expect(youMatches(facts(), NO_FILTERS)).toBe(true);
    // Acceptance 5: phone only and 15 minutes: no board, 15 minutes or less.
    const phone15 = { ...NO_FILTERS, kit: 'phone', time: 'short' } as const;
    expect(youMatches(facts(), phone15)).toBe(true);
    expect(youMatches(facts({ kit: 'phone' }), phone15)).toBe(true);
    expect(youMatches(facts({ kit: 'microbit' }), phone15)).toBe(false);
    expect(youMatches(facts({ time: 'lesson' }), phone15)).toBe(false);
    expect(youMatches(facts({ time: 'short' }), { ...NO_FILTERS, time: 'weekend' })).toBe(true);
    expect(youMatches(facts(), { ...NO_FILTERS, interest: 'space' })).toBe(false);
    expect(youMatches(facts({ costs: ['under200'] }), { ...NO_FILTERS, cost: 'under50' })).toBe(
      false
    );
  });

  it('remembers the kit on the phone', () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v)
    };
    expect(loadKit(store)).toBe('');
    saveKit(store, 'microbit');
    expect(loadKit(store)).toBe('microbit');
    map.set('rfa-you-kit-v1', 'spaceship');
    expect(loadKit(store)).toBe('');
    expect(loadKit(null)).toBe('');
  });
});
