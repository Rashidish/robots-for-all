import { describe, expect, it } from 'vitest';
import { estimate, type Factor, shareOnPaper, totalPages } from './paper';

const f = (factor: Factor['factor'], value: number): Factor => ({
  factor,
  value,
  source: 'A published study',
  as_of: '2026-12-06'
});

describe('paper estimates (paper use PU-5, PU-6)', () => {
  it('shows nothing beyond pages and sheets until a factor is set', () => {
    expect(estimate(120, [])).toEqual({ pages: 120, sheets: 120 });
  });

  it('turns pages into sheets, trees, water and CO₂ with the factors set', () => {
    const factors = [
      f('double_sided_share', 0.5),
      f('sheets_per_tree', 8000),
      f('litres_per_sheet', 10),
      f('co2_grams_per_sheet', 5)
    ];
    // Half the pages double-sided: 1000 pages on 750 sheets.
    expect(estimate(1000, factors)).toEqual({
      pages: 1000,
      sheets: 750,
      trees: 0.09,
      litres: 7500,
      co2Kg: 3.8
    });
  });

  it('works out the share on paper only when both counts are known', () => {
    expect(shareOnPaper({ kind: 'formal_task', sheets: null, on_paper: 30, on_screen: 10 })).toBe(
      0.75
    );
    expect(
      shareOnPaper({ kind: 'formal_task', sheets: null, on_paper: null, on_screen: 10 })
    ).toBeNull();
    expect(totalPages([{ kind: 'handbook', sheets: 40, on_paper: null, on_screen: null }])).toBe(
      40
    );
  });
});
