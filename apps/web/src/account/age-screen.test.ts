import { describe, expect, it } from 'vitest';
import {
  AGE_WAIT_KEY,
  AGE_WAIT_MS,
  ageStep,
  birthDate,
  monthNames,
  startWait,
  waiting
} from './age-screen';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m
  };
};

describe('age screen', () => {
  it('asks only when the switch is open and the adult has not answered', () => {
    expect(ageStep({ open: false, answered: false, paused: false })).toBe('ok');
    expect(ageStep({ open: true, answered: false, paused: false })).toBe('ask');
    expect(ageStep({ open: true, answered: true, paused: false })).toBe('ok');
    expect(ageStep({ open: false, answered: false, paused: true })).toBe('paused');
    expect(ageStep(null)).toBe('ok');
  });

  it('reads only real dates', () => {
    expect(birthDate('17', '5', '1990')).toBe('1990-05-17');
    expect(birthDate(' 1', '12', '2001 ')).toBe('2001-12-01');
    expect(birthDate('29', '2', '2004')).toBe('2004-02-29');
    expect(birthDate('29', '2', '2003')).toBeNull();
    expect(birthDate('31', '4', '1990')).toBeNull();
    expect(birthDate('10', '5', '90')).toBeNull();
    expect(birthDate('', '5', '1990')).toBeNull();
    expect(birthDate('10', '', '1990')).toBeNull();
    expect(birthDate('1.5', '5', '1990')).toBeNull();
  });

  it('makes the phone wait 24 hours after an under-18 answer', () => {
    const store = memory();
    expect(waiting(1000, store)).toBe(false);
    startWait(1000, store);
    expect(waiting(1000 + AGE_WAIT_MS - 1, store)).toBe(true);
    expect(waiting(1000 + AGE_WAIT_MS, store)).toBe(false);
    expect(store.m.has(AGE_WAIT_KEY)).toBe(false);
  });

  it('ignores a time in the future or nonsense', () => {
    const store = memory();
    store.setItem(AGE_WAIT_KEY, String(10 * AGE_WAIT_MS));
    expect(waiting(1000, store)).toBe(false);
    store.setItem(AGE_WAIT_KEY, 'soon');
    expect(waiting(1000, store)).toBe(false);
    expect(waiting(1000, null)).toBe(false);
  });

  it('names the twelve months in the page language', () => {
    const en = monthNames('en');
    expect(en).toHaveLength(12);
    expect(en[0]).toBe('January');
    expect(monthNames('not a language!')).toHaveLength(12);
  });
});
