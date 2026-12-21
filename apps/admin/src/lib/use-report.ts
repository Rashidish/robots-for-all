// Reports → Devices, use and boards (impact reporting IR-8d1, IR-41; migration 0347): one month of
// one measure, split by up to three of the measure's own columns. The database merges every group
// under the minimum into "other"; this file only reads the form and shapes the table. Devices are
// their own measure and never added to people; places come from the connection, so approximate.

export const USE_MEASURES = {
  devices_visited: 'Devices that visited',
  devices_active: 'Devices that opened a lesson or tool',
  devices_registered: 'Devices first signed in on',
  lesson_opens: 'Lesson opens (once a device a day)',
  tool_uses: 'Tool uses (once a device a day)',
  learning_actions: 'Learning actions',
  hardware_share: 'Real board or simulator',
  board_flashes: 'Programs sent to a board',
  board_connects: 'Live board connections',
  boards_in_use: 'Distinct boards (after the month closes)',
  expansion_flashes: 'Programs sent with an expansion board driver',
  expansion_boards: 'Expansion boards (estimate, after the month closes)'
} as const;
export type UseMeasure = keyof typeof USE_MEASURES;

export const USE_SPLIT_LABELS = {
  item: 'Lesson, tool or action',
  source: 'Real board or simulator',
  signed_in: 'Signed in',
  controller: 'Board',
  profile: 'Expansion board driver',
  confirmed: 'Chip found',
  country: 'Country',
  region: 'Province or state',
  city: 'City (approximate)'
} as const;
export type UseSplit = keyof typeof USE_SPLIT_LABELS;

const AREA: UseSplit[] = ['country', 'region', 'city'];

/** The splits each measure allows (the same lists as use_cells). */
export function splitsFor(m: UseMeasure): UseSplit[] {
  if (m.startsWith('devices_')) return ['signed_in', ...AREA];
  if (m === 'lesson_opens' || m === 'tool_uses' || m === 'learning_actions')
    return ['item', 'signed_in', ...AREA];
  if (m === 'hardware_share') return ['source', 'signed_in', ...AREA];
  if (m === 'expansion_flashes' || m === 'expansion_boards')
    return ['profile', 'confirmed', ...AREA];
  return ['controller', ...AREA];
}

export interface UseQuery {
  measure: UseMeasure;
  month: string;
  splits: UseSplit[];
  filters: Partial<Record<UseSplit, string>>;
}

export interface UseCell {
  cell: Partial<Record<UseSplit, string | boolean | null>>;
  value: number | null;
  suppressed: boolean;
}

const isMeasure = (s: string): s is UseMeasure => Object.hasOwn(USE_MEASURES, s);

/** The query from the page's GET form; the month defaults to last month. */
export function useQuery(params: URLSearchParams, today: string): UseQuery {
  const raw = params.get('measure') ?? '';
  const measure: UseMeasure = isMeasure(raw) ? raw : 'devices_active';
  const allowed = splitsFor(measure);
  const m = params.get('month') ?? '';
  const [y, mo] = today.split('-').map(Number);
  const last = mo === 1 ? `${(y ?? 0) - 1}-12` : `${y}-${String((mo ?? 1) - 1).padStart(2, '0')}`;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : last;
  const splits = [
    ...new Set(params.getAll('split').filter((s): s is UseSplit => allowed.includes(s as UseSplit)))
  ].slice(0, 3);
  const filters: UseQuery['filters'] = {};
  for (const k of allowed) {
    const v = (params.get(`f_${k}`) ?? '').trim().slice(0, 60);
    if (v) filters[k] = k === 'country' ? v.toUpperCase() : v;
  }
  return { measure, month, splits: splits.filter((s) => !filters[s]), filters };
}

/** How a cell's value shows. */
export function shownUse(split: UseSplit, v: string | boolean | null | undefined): string {
  if (v === 'other') return 'Other (small groups merged)';
  if (v === null || v === undefined || v === '') return 'Not known';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (split === 'source') return v === 'board' ? 'Real board' : 'Simulator';
  return v;
}

/** Whether the measure's figures are estimates (expansion boards come from pairs). */
export const isEstimate = (m: UseMeasure): boolean => m === 'expansion_boards';

const csvField = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

/** The table as CSV, with hidden groups in words. */
export function useCsv(q: UseQuery, rows: readonly UseCell[], min: number): string {
  const head = `${q.measure}${isEstimate(q.measure) ? ' (estimate)' : ''}`;
  const lines = [['month', ...q.splits, head].join(',')];
  for (const r of rows)
    lines.push(
      [
        q.month,
        ...q.splits.map((s) => shownUse(s, r.cell[s])),
        r.suppressed || r.value === null ? `fewer than ${min}` : String(r.value)
      ]
        .map(csvField)
        .join(',')
    );
  return `${lines.join('\r\n')}\r\n`;
}
