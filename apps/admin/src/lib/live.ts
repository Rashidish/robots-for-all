// People → Live coaches and Live reports (live sessions spec §8, FR-14, FR-15; LS-7b). The
// database (migration 0241) checks who may do each thing; this file shapes what the pages show.

export interface CoachRow {
  user_id: string;
  display_name: string | null;
  applied_at: string | null;
  verified_at: string | null;
  revoked_at: string | null;
  checks_done: number;
  checks_needed: number;
  verified: boolean;
}

export interface CoachCheck {
  kind: string;
  about: string;
  required: boolean;
  done_on: string | null;
  expires_on: string | null;
  recorded_at: string | null;
}

export type CoachState = 'stopped' | 'verified' | 'lapsed' | 'ready' | 'waiting';

/** Where a coach stands, for the list: stopped, verified, a check run out, ready to verify, or still waiting. */
export function coachState(c: CoachRow): CoachState {
  if (c.revoked_at) return 'stopped';
  if (c.verified) return 'verified';
  if (c.verified_at) return 'lapsed';
  return c.checks_done >= c.checks_needed ? 'ready' : 'waiting';
}

export const STATE_WORDS: Record<CoachState, string> = {
  stopped: 'Stopped',
  verified: 'Verified',
  lapsed: 'A check has run out: record it again',
  ready: 'Every check done: ready to verify',
  waiting: 'Checks still to do'
};

/** A check's state on a given day (YYYY-MM-DD): missing, done, or run out. */
export function checkState(c: CoachCheck, today: string): 'missing' | 'done' | 'expired' {
  if (!c.done_on) return 'missing';
  return c.expires_on && c.expires_on < today ? 'expired' : 'done';
}

export type ReportKind = 'safety' | 'behaviour' | 'content' | 'technical' | 'other';

export const REPORT_KINDS: Record<ReportKind, string> = {
  safety: 'Someone may be unsafe',
  behaviour: 'Behaviour',
  content: 'Something shown or said',
  technical: 'Technical',
  other: 'Something else'
};

export interface ReportRow {
  id: number;
  session_id: string;
  title: string;
  starts_at: string;
  host_name: string | null;
  kind: ReportKind;
  body: string | null;
  status: 'open' | 'closed';
  outcome: string | null;
  created_at: string;
  closed_at: string | null;
}

/** Safety reports first, then the oldest. */
export function sortReports(rows: readonly ReportRow[]): ReportRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.kind === 'safety') - Number(a.kind === 'safety') ||
      a.created_at.localeCompare(b.created_at)
  );
}

export interface OpenedLog {
  session: {
    title: string;
    starts_at: string;
    ended_at: string | null;
    audience: string;
    host: string | null;
  } | null;
  people: {
    identity: string;
    role: string;
    status: string;
    name: string | null;
    joined_at: string;
    left_at: string | null;
  }[];
  log: {
    at: string;
    actor: string | null;
    action: string;
    target: string | null;
    detail: unknown;
  }[];
  questions: { at: string; asker: string; body: string; flag: string | null }[];
  reports: { id: number; at: string; reporter: string; kind: string; body: string | null }[];
}

/** Session identities to names, so the opened log reads as who did what. */
export function namesOf(log: OpenedLog): (identity: string | null) => string {
  const names = new Map(log.people.map((p) => [p.identity, `${p.name ?? '?'} (${p.role})`]));
  return (identity) => (identity ? (names.get(identity) ?? identity) : '');
}

/** A log reason must say who asked and why (the database wants 10 to 300 characters). */
export const reasonOk = (why: string): boolean => {
  const t = why.trim();
  return t.length >= 10 && t.length <= 300;
};
