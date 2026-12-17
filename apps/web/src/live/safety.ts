// Safeguarding on the site (live sessions spec §8, FR-14; LS-7c1): Report a problem from inside a
// session (learners, observers, the coach and co-hosts), and Coach with us for adults who want to
// host. The database checks who may report and keeps it to three a person a session (migration
// 0241); the back office reads the reports (LS-7b).
import { rpc } from './learner';

type Fetch = typeof fetch;

export const REPORT_KINDS = ['safety', 'behaviour', 'content', 'technical', 'other'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const MAX_REPORT = 500;

export const report = (f: Fetch, token: string, session: string, kind: ReportKind, body: string) =>
  rpc<number>(f, token, 'live_report', {
    p_session: session,
    p_kind: kind,
    p_body: body.trim().slice(0, MAX_REPORT) || null
  });

/** Which words to show when a report didn't go. */
export function reportError(error: string): string {
  if (error === 'offline') return 'live_offline';
  if (/three times/.test(error)) return 'live_report_limit';
  return 'live_report_failed';
}

export interface CoachCheck {
  applied_at: string | null;
  verified: boolean;
  revoked: boolean;
  kind: string;
  about: string;
  required: boolean;
  done: boolean;
}

export const coachStatus = (f: Fetch, token: string) =>
  rpc<CoachCheck[]>(f, token, 'live_coach_status');
export const coachApply = (f: Fetch, token: string) =>
  rpc<null>(f, token, 'live_coach_apply', { p_agree: true });

export type CoachStage = 'new' | 'checking' | 'verified' | 'stopped';

/** Where an adult stands, from their check rows (none: they haven't applied). */
export function coachStage(rows: readonly CoachCheck[]): CoachStage {
  const first = rows[0];
  if (!first) return 'new';
  if (first.revoked) return 'stopped';
  if (first.verified) return 'verified';
  return first.applied_at ? 'checking' : 'new';
}

/** The checks we know words for (others show the back office's own words). */
export const CHECK_KINDS = [
  'identity',
  'police_clearance',
  'nrso',
  'child_protection',
  'code_of_conduct',
  'training'
] as const;
