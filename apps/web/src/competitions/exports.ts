// Event builder EV-27: the organiser's exports after an event (migration 0112). The database
// decides what is in them and withholds small counts of people; these helpers turn each file into
// CSV rows and the report's values into words.

export type ExportFile = 'team_list' | 'results' | 'winners' | 'judging_panel' | 'participation';

export interface Exports {
  files: ExportFile[];
  min_group: number;
  name: string;
  team_list: Record<string, unknown>[] | null;
  results: Record<string, unknown>[] | null;
  winners: Record<string, unknown>[] | null;
  judging_panel: Record<string, unknown>[] | null;
  participation: Record<string, unknown> | null;
  report: { heading: string; fill: string; value: number | null }[];
}

/** The columns of each list file, in order. */
export const COLUMNS: Record<Exclude<ExportFile, 'participation'>, string[]> = {
  team_list: [
    'team',
    'category',
    'school',
    'class',
    'guest',
    'members',
    'nicknames',
    'arrived',
    'inspection'
  ],
  results: ['place', 'team', 'category', 'value', 'decided_by'],
  winners: ['category', 'place', 'place_name', 'award', 'team', 'members', 'guest'],
  judging_panel: ['name', 'roles', 'head', 'panel']
};

/** One cell as text: lists joined, yes/no for true/false, empty for nothing. */
export function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(cell).join(', ');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v as string | number);
}

/**
 * A CSV field, quoted when needed. A field starting with = + - @ (or a tab or carriage return) is
 * prefixed with ' so a spreadsheet never runs it as a formula (team names are typed by people).
 */
export function field(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const toCsv = (rows: string[][]): string =>
  rows.map((r) => r.map(field).join(',')).join('\r\n') + '\r\n';

/** A list file as CSV, with its header row. */
export function listCsv(
  file: Exclude<ExportFile, 'participation'>,
  rows: Record<string, unknown>[]
): string {
  const cols = COLUMNS[file];
  return toCsv([cols, ...rows.map((r) => cols.map((c) => cell(r[c])))]);
}

/** Participation counts as CSV: the totals, then one row per category. */
export function participationCsv(p: Record<string, unknown>, fewer: string): string {
  const shown = (v: unknown) => (v === null || v === undefined ? fewer : cell(v));
  const totals = Object.entries(p).filter(([k]) => k !== 'by_category');
  const cats = (p['by_category'] as Record<string, unknown>[] | undefined) ?? [];
  return toCsv([
    ['count', 'value'],
    ...totals.map(([k, v]) => [k, shown(v)]),
    [],
    ['category', 'participants', 'female', 'male'],
    ...cats.map((c) => [
      cell(c['category']),
      shown(c['participants']),
      shown(c['female']),
      shown(c['male'])
    ])
  ]);
}

/** The report's value in words: a withheld count says "fewer than N". */
export const reportValue = (v: number | null, fewer: string): string =>
  v === null ? fewer : String(v);
