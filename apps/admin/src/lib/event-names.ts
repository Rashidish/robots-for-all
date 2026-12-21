// Children's names at events, EN-a (docs/specs/event-names.md EN-3; migration 0319): the data
// protection officer's list of requests and the decision form. The database checks the role,
// the legal switch and that an approval only lowers (name level, places, days).

export const PLACES = ['results', 'big_screen', 'certificates', 'sheets', 'other_body'] as const;
export const LEVELS = ['first', 'first_initial', 'full'] as const;
export type Place = (typeof PLACES)[number];
export type Level = (typeof LEVELS)[number];

export const PLACE_LABELS: Record<Place, string> = {
  results: 'Results and leaderboard',
  big_screen: 'Big screen',
  certificates: 'Certificates',
  sheets: 'Printed sheets',
  other_body: 'Sent to another body'
};
export const LEVEL_LABELS: Record<Level, string> = {
  first: 'First name only',
  first_initial: 'First name and surname initial',
  full: 'Full name'
};
export const STATUS_LABELS: Record<string, string> = {
  asked: 'Waiting',
  approved: 'Approved',
  refused: 'Refused',
  withdrawn: 'Withdrawn by the organiser',
  expired: 'Ended (its days ran out)'
};

export interface NameRequest {
  id: string;
  status: 'asked' | 'approved' | 'refused' | 'withdrawn' | 'expired';
  event: string;
  event_id: string;
  official: boolean;
  organiser: string;
  justification: string;
  places: Place[];
  name_level: Level;
  days: number;
  other_bodies: string | null;
  outside_sa: boolean;
  asked_at: string;
  decided_at: string | null;
  decision_reason: string | null;
  names_until: string | null;
  /** The lawyer's check of sending names outside South Africa (EN-7, migration 0322). */
  transfer_check: { reference: string; recorded_at: string } | null;
  /** A link to the rules that need names (EN-2, migration 0324), or null. */
  rules_link: string | null;
}

/** The levels an approval may choose: the one asked for and any lower. */
export const levelsUpTo = (asked: Level): Level[] => LEVELS.slice(0, LEVELS.indexOf(asked) + 1);

export interface Decision {
  id: string;
  approve: boolean;
  reason: string;
  level: Level | null;
  places: Place[] | null;
  days: number | null;
}

/**
 * Reads the decision form for one request: approve or refuse, the reason and (approving) the
 * chosen level, places and days, kept within what was asked. Returns an error to show instead
 * when the form can't be sent.
 */
export function readDecision(form: FormData, req: NameRequest): Decision | { error: string } {
  const approve = form.get('decision') === 'approve';
  const reason = String(form.get('reason') ?? '').trim();
  if (reason.length < 5) return { error: 'Give a reason for the decision.' };
  if (!approve) return { id: req.id, approve, reason, level: null, places: null, days: null };
  const levelRaw = String(form.get('level') ?? req.name_level);
  const level = levelsUpTo(req.name_level).find((l) => l === levelRaw);
  if (!level) return { error: 'The name level can only stay the same or go lower.' };
  const places = req.places.filter((p) => form.getAll('place').includes(p));
  if (places.length === 0) return { error: 'Keep at least one place, or refuse the request.' };
  const days = Number(form.get('days') ?? req.days);
  if (!Number.isInteger(days) || days < 1 || days > req.days)
    return { error: `Days can be 1 to ${String(req.days)}.` };
  return { id: req.id, approve, reason, level, places, days };
}
