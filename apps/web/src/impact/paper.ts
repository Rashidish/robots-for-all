// Paper estimates (paper use PU-5, PU-6): from pages printed to sheets of paper, and, once the
// owner has set a factor with its source, to trees, water and CO₂. Nothing is assumed: an estimate
// whose factor isn't set is left out. Shared by the back office and the SMT's school view.

export const FACTORS = [
  'sheets_per_tree',
  'litres_per_sheet',
  'co2_grams_per_sheet',
  'double_sided_share'
] as const;
export type FactorId = (typeof FACTORS)[number];

export interface Factor {
  factor: FactorId;
  value: number;
  source: string;
  as_of: string;
}

/** One kind's paper: pages printed and learner work done on paper or on screen. */
export interface PaperRow {
  kind: string;
  sheets: number | null;
  on_paper: number | null;
  on_screen: number | null;
}

export interface Estimate {
  /** A4 pages printed (the `paper_sheets` measure). */
  pages: number;
  /** Sheets of paper: fewer than pages when some is printed double-sided. */
  sheets: number;
  trees?: number;
  litres?: number;
  co2Kg?: number;
}

const valueOf = (factors: readonly Factor[], id: FactorId): number | undefined => {
  const f = factors.find((x) => x.factor === id);
  return f && Number.isFinite(f.value) && f.value > 0 ? f.value : undefined;
};

/** What the pages printed come to; each estimate only when its factor is set. */
export function estimate(pages: number, factors: readonly Factor[]): Estimate {
  const share = Math.min(1, valueOf(factors, 'double_sided_share') ?? 0);
  // A page printed double-sided takes half a sheet.
  const sheets = Math.round(pages * (1 - share / 2));
  const out: Estimate = { pages, sheets };
  const perTree = valueOf(factors, 'sheets_per_tree');
  const litres = valueOf(factors, 'litres_per_sheet');
  const grams = valueOf(factors, 'co2_grams_per_sheet');
  if (perTree) out.trees = Math.round((sheets / perTree) * 100) / 100;
  if (litres) out.litres = Math.round(sheets * litres);
  if (grams) out.co2Kg = Math.round((sheets * grams) / 100) / 10;
  return out;
}

/** The share of a kind's work done on paper (0–1), when both counts are known. */
export function shareOnPaper(row: PaperRow): number | null {
  if (row.on_paper == null || row.on_screen == null) return null;
  const total = row.on_paper + row.on_screen;
  return total > 0 ? row.on_paper / total : null;
}

/** All pages printed in a summary (what moving everything printed online would save). */
export const totalPages = (rows: readonly PaperRow[]): number =>
  rows.reduce((n, r) => n + (r.sheets ?? 0), 0);

/** Each factor's source, for "estimate: source" lines. */
export const sources = (factors: readonly Factor[]): string[] =>
  factors.map((f) => `${f.source} (${f.as_of})`);
