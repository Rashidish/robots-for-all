import { describe, expect, it } from 'vitest';
import { fromQuery, matches, toQuery } from './filter';

const crocodile = { grades: [3, 4], mechanism: 'lever', cost: 5, machines: [] };
const gears = {
  grades: [5, 6, 7],
  mechanism: 'gear',
  cost: 10,
  machines: ['gear-train', 'bushing']
};
const any = {
  grade: null,
  mechanism: null,
  maxCost: null,
  machine: null,
  have: null,
  caps: null
};

describe('lesson filters', () => {
  it('shows everything with no filters', () => {
    expect([crocodile, gears].filter((l) => matches(l, any))).toHaveLength(2);
  });

  it('filters by grade, mechanism and cost together', () => {
    expect(matches(crocodile, { ...any, grade: 4 })).toBe(true);
    expect(matches(gears, { ...any, grade: 4 })).toBe(false);
    expect(matches(gears, { ...any, mechanism: 'gear', maxCost: 10 })).toBe(true);
    expect(matches(gears, { ...any, maxCost: 5 })).toBe(false);
  });

  it('filters by a Machines topic the lesson uses (machines spec FR-13)', () => {
    expect(matches(gears, { ...any, machine: 'bushing' })).toBe(true);
    expect(matches(crocodile, { ...any, machine: 'bushing' })).toBe(false);
  });

  it('reads and writes the address bar, ignoring bad values', () => {
    expect(
      fromQuery(new URLSearchParams('grade=4&mechanism=gear&cost=10&machine=gear-train'))
    ).toEqual({
      grade: 4,
      mechanism: 'gear',
      maxCost: 10,
      machine: 'gear-train',
      have: null,
      caps: null
    });
    expect(
      fromQuery(new URLSearchParams('grade=four&mechanism=<script>&cost=-1&machine=x"y'))
    ).toEqual(any);
    expect(toQuery({ grade: 5, mechanism: null, maxCost: 30, machine: 'crank', have: null })).toBe(
      '?grade=5&cost=30&machine=crank'
    );
    expect(toQuery(any)).toBe('');
  });

  it('filters by a CAPS code the lesson covers (caps-reference CR-4)', () => {
    const tagged = { ...gears, caps: ['R.5', 'C.3'] };
    expect(matches(tagged, { ...any, caps: 'R.5' })).toBe(true);
    expect(matches(tagged, { ...any, caps: 'D.1' })).toBe(false);
    expect(matches(crocodile, { ...any, caps: 'R.5' })).toBe(false);
    // The community project list leaves the CAPS filter out.
    const projects = { grade: null, mechanism: null, maxCost: null, machine: null, have: null };
    expect(matches(crocodile, projects)).toBe(true);
    expect(fromQuery(new URLSearchParams('caps=RS.6.3')).caps).toBe('RS.6.3');
    expect(fromQuery(new URLSearchParams('caps=R.99')).caps).toBeNull();
    expect(toQuery({ ...any, grade: 6, caps: 'RS.6.3' })).toBe('?grade=6&caps=RS.6.3');
  });

  it('keeps only what can be built from the parts I have (project library PL-5)', () => {
    const motor = { ...crocodile, parts: ['hobby-motor', 'aa-battery-holder'] };
    const have = ['hobby-motor', 'aa-battery-holder', 'skewer'];
    expect(matches(motor, { ...any, have })).toBe(true);
    expect(matches(motor, { ...any, have: ['hobby-motor'] })).toBe(false);
    // Household things only (no catalogue parts): always buildable.
    expect(matches(crocodile, { ...any, have: ['skewer'] })).toBe(true);
    expect(fromQuery(new URLSearchParams('have=hobby-motor,bad id,skewer,skewer')).have).toEqual([
      'hobby-motor',
      'skewer'
    ]);
    expect(fromQuery(new URLSearchParams('have=')).have).toBeNull();
    expect(toQuery({ ...any, have: ['hobby-motor', 'skewer'] })).toBe('?have=hobby-motor%2Cskewer');
  });
});
