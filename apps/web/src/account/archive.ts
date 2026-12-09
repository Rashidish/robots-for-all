// The school's archive of formal records (assessment ASM-6e2b): rows from `formal_archive`
// (migration 0134), by Learner ID only, as CSV for the school to keep.

export interface ArchiveRow {
  task: string;
  class: string;
  due_at: string;
  delete_after: string;
  learner_id: string;
  status: string;
  percent: number | string | null;
  marked_at: string | null;
  hand_in_locked: boolean;
}

const HEADER = [
  'learner_id',
  'task',
  'class',
  'due_date',
  'status',
  'percent',
  'marked_date',
  'locked_hand_in',
  'deleted_after'
];

/** A CSV cell: quoted when it holds a comma, quote or line break; formulas made plain text. */
export function csvCell(v: string): string {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The archive as CSV, one row per learner per task, with a header row. */
export function archiveCsv(rows: ArchiveRow[]): string {
  const lines = [
    HEADER,
    ...rows.map((r) => [
      r.learner_id,
      r.task,
      r.class,
      r.due_at.slice(0, 10),
      r.status,
      r.percent == null ? '' : String(Number(r.percent)),
      r.marked_at ? r.marked_at.slice(0, 10) : '',
      r.hand_in_locked ? 'yes' : 'no',
      r.delete_after.slice(0, 10)
    ])
  ];
  return `${lines.map((l) => l.map(csvCell).join(',')).join('\n')}\n`;
}

/** The earliest date anything in the archive is deleted, or null when it is empty. */
export function firstDeletion(rows: ArchiveRow[]): string | null {
  return rows.reduce<string | null>(
    (min, r) => (min === null || r.delete_after < min ? r.delete_after.slice(0, 10) : min),
    null
  );
}
