// Reports → Where active users are (impact reporting IR-7b1, IR-34; migration 0344): one month of
// place counts, split by up to three of country, region, city and user type. The database merges
// every group under the minimum into "other"; this file only reads the form and shapes the table.
// Places come from the request's IP area, so every figure is labelled approximate.

export const PLACE_SPLITS = ['country', 'region', 'city', 'user_type'] as const;
export type PlaceSplit = (typeof PLACE_SPLITS)[number];

export const PLACE_LABELS: Record<PlaceSplit, string> = {
  country: 'Country',
  region: 'Province or state',
  city: 'City (approximate)',
  user_type: 'User type'
};

export interface PlaceQuery {
  month: string;
  splits: PlaceSplit[];
  filters: Partial<Record<PlaceSplit, string>>;
}

export interface PlaceCell {
  cell: Partial<Record<PlaceSplit, string | null>>;
  value: number | null;
  suppressed: boolean;
}

const isSplit = (s: string): s is PlaceSplit => (PLACE_SPLITS as readonly string[]).includes(s);

/** The query from the page's GET form; the month defaults to last month. */
export function placeQuery(params: URLSearchParams, today: string): PlaceQuery {
  const m = params.get('month') ?? '';
  const [y, mo] = today.split('-').map(Number);
  const last = mo === 1 ? `${(y ?? 0) - 1}-12` : `${y}-${String((mo ?? 1) - 1).padStart(2, '0')}`;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : last;
  const splits = [...new Set(params.getAll('split').filter(isSplit))].slice(0, 3);
  const filters: PlaceQuery['filters'] = {};
  for (const k of PLACE_SPLITS) {
    const v = (params.get(`f_${k}`) ?? '').trim().slice(0, 60);
    if (v) filters[k] = k === 'country' ? v.toUpperCase() : v;
  }
  // A split already fixed by a filter adds nothing.
  return { month, splits: splits.filter((s) => !filters[s]), filters };
}

/** How a cell's value shows: "other", "not known" for a missing region or city, or the name. */
export function shownPlace(split: PlaceSplit, v: string | null | undefined): string {
  if (v === 'other') return 'Other (small groups merged)';
  if (v === null || v === undefined || v === '') return 'Not known';
  if (split === 'user_type') return v === 'learner' ? 'Learners' : v === 'adult' ? 'Adults' : v;
  return v;
}

const csvField = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

/** The table as CSV, with the approximate label and hidden groups in words. */
export function placesCsv(q: PlaceQuery, rows: readonly PlaceCell[], min: number): string {
  const lines = [['month', ...q.splits, 'active users (approximate)'].join(',')];
  for (const r of rows)
    lines.push(
      [
        q.month,
        ...q.splits.map((s) => shownPlace(s, r.cell[s])),
        r.suppressed || r.value === null ? `fewer than ${min}` : String(r.value)
      ]
        .map(csvField)
        .join(',')
    );
  return `${lines.join('\r\n')}\r\n`;
}
