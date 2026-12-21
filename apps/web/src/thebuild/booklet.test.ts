import { describe, expect, it } from 'vitest';
import { bookletSheets, impose, paddedPages, paginate, printItem } from './booklet';

describe('Booklet to print', () => {
  it('imposes 8 pages on 2 sheets in the order of TB-13', () => {
    expect(impose(8).map((s) => `${s.sheet}${s.side[0]}:${s.left}|${s.right}`)).toEqual([
      '1f:8|1',
      '1b:2|7',
      '2f:6|3',
      '2b:4|5'
    ]);
    expect(bookletSheets(8)).toBe(2);
  });

  it('imposes the 4-page special edition on one sheet', () => {
    expect(impose(4).map((s) => [s.left, s.right])).toEqual([
      [4, 1],
      [2, 3]
    ]);
    expect(bookletSheets(4)).toBe(1);
  });

  it('puts every page on paper exactly once, facing pages adding up', () => {
    for (const n of [4, 8, 12, 16]) {
      const sides = impose(n);
      const all = sides.flatMap((s) => [s.left, s.right]).sort((a, b) => a - b);
      expect(all).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      for (const s of sides) expect(s.left + s.right).toBe(n + 1);
    }
    expect(() => impose(6)).toThrow();
  });

  it('names the printed issue without the reader', () => {
    expect(printItem('2027-02', 0, 'learners')).toBe('the-build-2027-02-learners');
    expect(printItem('2027-02', 1, 'adults')).toBe('the-build-2027-02-s1-adults');
  });
});

describe('paginate (the adult edition)', () => {
  it('fills pages in order without splitting a block', () => {
    expect(paginate([40, 40, 40, 40, 40], 100)).toEqual([[0, 1], [2, 3], [4]]);
  });
  it('gives a block taller than a page a page of its own', () => {
    expect(paginate([30, 250, 30], 100)).toEqual([[0], [1], [2]]);
  });
  it('keeps a headline with the block after it', () => {
    expect(paginate([50, 20, 60], 100, [false, true, false])).toEqual([[0], [1, 2]]);
  });
  it('makes no pages from no blocks', () => {
    expect(paginate([], 100)).toEqual([]);
  });
  it('pads cover, content and back page to a multiple of 4', () => {
    expect(paddedPages(1)).toBe(4);
    expect(paddedPages(2)).toBe(4);
    expect(paddedPages(3)).toBe(8);
    expect(paddedPages(6)).toBe(8);
    expect(paddedPages(7)).toBe(12);
  });
});
