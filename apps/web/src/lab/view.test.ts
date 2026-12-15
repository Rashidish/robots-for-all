import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEW, readView, saveView, startView, VIEW_KEY } from './view';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};

describe('lab view switch (EL-16)', () => {
  it('remembers the last view and ignores anything else', () => {
    const s = memory();
    expect(readView(s)).toBe(DEFAULT_VIEW);
    saveView(s, 'breakout');
    expect(readView(s)).toBe('breakout');
    s.setItem(VIEW_KEY, 'sideways');
    expect(readView(s)).toBe(DEFAULT_VIEW);
    expect(readView(null)).toBe(DEFAULT_VIEW);
  });

  it('opens in breakout first, and a lesson lock wins over the last view (EL-f2)', () => {
    const s = memory();
    expect(DEFAULT_VIEW).toBe('breakout');
    expect(startView(s, null)).toBe('breakout');
    saveView(s, 'diagram');
    expect(startView(s, null)).toBe('diagram');
    expect(startView(s, 'board')).toBe('board');
  });
});
