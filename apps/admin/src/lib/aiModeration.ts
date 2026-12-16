// AI first moderation in the back office (assessment §6.5, §6.6; ASM-8c2): the owner records
// calibration runs, sets the agreement floor and fallback and the caps per school. The database
// checks the owner role and audits every change (migration 0230); this file only reads forms.

export type CheckKind = 'task' | 'marking';
export type EvidenceKind = 'digital' | 'photo' | 'scan';

export interface ModerationSettings {
  agreement_floor: number | null;
  agreement_window: number;
  agreement_min: number;
  fallback: 'advisory' | 'off';
  school_daily_cap: number | null;
  school_term_cap: number | null;
  updated_at: string;
}
export interface CalibrationRun {
  kind: CheckKind;
  task_type: string;
  evidence: EvidenceKind | null;
  prompt_version: string;
  items: number;
  matched: number;
  passed: boolean;
  note: string | null;
  recorded_at: string;
}
export interface Agreement {
  kind: CheckKind;
  task_type: string;
  answered: number;
  agreed: number;
  mode: 'live' | 'advisory' | 'off';
}
export interface Overview {
  settings: ModerationSettings;
  calibrations: CalibrationRun[];
  agreement: Agreement[];
}

/** The task types a formal programme's slots use (assessment §3; migration 0079). */
export { TASK_TYPES } from '../../../../packages/assess/src/pack';

export const KIND_WORDS: Record<CheckKind, string> = {
  task: 'Tasks (the DH’s review)',
  marking: 'Marking'
};
export const EVIDENCE_WORDS: Record<EvidenceKind, string> = {
  digital: 'Digital work',
  photo: 'Photos',
  scan: 'Scans'
};
export const MODE_WORDS: Record<Agreement['mode'], string> = {
  live: 'Live',
  advisory: 'Advisory only',
  off: 'Off'
};

const num = (v: FormDataEntryValue | null) =>
  String(v ?? '')
    .trim()
    .replace(',', '.');

/** One calibration run from the form: marking needs an evidence kind, tasks none. */
export function calibrationFromForm(form: FormData):
  | {
      kind: CheckKind;
      type: string;
      evidence: EvidenceKind | null;
      prompt: string;
      items: number;
      matched: number;
      note: string | null;
    }
  | { problem: string } {
  const kind = String(form.get('kind') ?? '');
  if (kind !== 'task' && kind !== 'marking') return { problem: 'Choose tasks or marking.' };
  const type = String(form.get('task_type') ?? '');
  if (!/^[a-z_]{1,40}$/.test(type)) return { problem: 'Choose a task type.' };
  const ev = String(form.get('evidence') ?? '');
  let evidence: EvidenceKind | null = null;
  if (kind === 'marking') {
    if (ev !== 'digital' && ev !== 'photo' && ev !== 'scan')
      return { problem: 'Marking is calibrated per kind of evidence: choose one.' };
    evidence = ev;
  }
  const prompt = String(form.get('prompt') ?? '').trim();
  if (!/^[a-z]+-[0-9]+$/.test(prompt))
    return { problem: 'The prompt version looks like task-1 or mark-2.' };
  const items = Number(num(form.get('items')));
  const matched = Number(num(form.get('matched')));
  if (!Number.isInteger(items) || items < 1 || items > 10000)
    return { problem: 'The set has 1 to 10 000 items.' };
  if (!Number.isInteger(matched) || matched < 0 || matched > items)
    return { problem: 'Items matched is a whole number, no more than the items.' };
  const note = String(form.get('note') ?? '').trim();
  if (note.length > 500) return { problem: 'The note is at most 500 characters.' };
  return { kind, type, evidence, prompt, items, matched, note: note || null };
}

/**
 * The settings from the form. An empty floor or cap is sent as null (no fallback, no cap); every
 * key is sent, so what the owner sees is what is saved.
 */
export function settingsFromForm(form: FormData): Record<string, unknown> | { problem: string } {
  const floorText = num(form.get('agreement_floor'));
  let floor: number | null = null;
  if (floorText !== '') {
    const pct = Number(floorText);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100)
      return { problem: 'The agreement floor is a percentage from 0 to 100, or empty.' };
    floor = Math.round(pct * 10) / 1000;
  }
  const window = Number(num(form.get('agreement_window')));
  if (!Number.isInteger(window) || window < 10 || window > 1000)
    return { problem: 'Agreement is worked out over 10 to 1 000 answers.' };
  const min = Number(num(form.get('agreement_min')));
  if (!Number.isInteger(min) || min < 1 || min > 1000)
    return { problem: 'The minimum number of answers is a whole number from 1 to 1 000.' };
  const fallback = String(form.get('fallback') ?? '');
  if (fallback !== 'advisory' && fallback !== 'off')
    return { problem: 'Choose advisory only or off.' };
  const cap = (name: string, words: string): number | null | { problem: string } => {
    const text = num(form.get(name));
    if (text === '') return null;
    const n = Number(text);
    if (!Number.isInteger(n) || n < 1) return { problem: `${words} is a whole number, or empty.` };
    return n;
  };
  const daily = cap('school_daily_cap', 'The daily cap per school');
  if (daily !== null && typeof daily === 'object') return daily;
  const term = cap('school_term_cap', 'The term cap per school');
  if (term !== null && typeof term === 'object') return term;
  return {
    agreement_floor: floor,
    agreement_window: window,
    agreement_min: min,
    fallback,
    school_daily_cap: daily,
    school_term_cap: term
  };
}

/** "47 of 50 (94%)". */
export function matchLine(r: Pick<CalibrationRun, 'items' | 'matched'>): string {
  return `${r.matched} of ${r.items} (${Math.floor((r.matched / r.items) * 100)}%)`;
}

/** "41 of 50 agreed (82%)", or a note that there are no answers yet. */
export function agreementLine(a: Pick<Agreement, 'answered' | 'agreed'>): string {
  if (a.answered === 0) return 'No answers yet';
  return `${a.agreed} of ${a.answered} agreed (${Math.floor((a.agreed / a.answered) * 100)}%)`;
}
