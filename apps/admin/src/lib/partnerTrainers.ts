// People → Partner trainers (outcome packages §5a.1, OP-a3). Partners deliver teacher training
// days and talks; their trainers pass the coaches' safeguarding checks and are trained on our
// material. The database (migration 0473) checks every step; this file shapes what the page shows.

export interface TrainerRow {
  user_id: string;
  display_name: string | null;
  partner: string;
  offers: string[];
  added_at: string;
  verified_at: string | null;
  revoked_at: string | null;
  ready: boolean;
  verified: boolean;
}

export type TrainerState = 'stopped' | 'verified' | 'lapsed' | 'ready' | 'waiting';

/** Where a trainer stands: stopped, verified, a check run out, ready to verify, or still waiting. */
export function trainerState(t: TrainerRow): TrainerState {
  if (t.revoked_at) return 'stopped';
  if (t.verified) return 'verified';
  if (t.verified_at) return 'lapsed';
  return t.ready ? 'ready' : 'waiting';
}

export const TRAINER_STATE_WORDS: Record<TrainerState, string> = {
  stopped: 'Stopped',
  verified: 'Verified: may deliver',
  lapsed: 'A check has run out: record it again',
  ready: 'Every check and training done: ready to verify',
  waiting: 'Checks or training still to do'
};

export const OFFER_WORDS: Record<string, string> = {
  training_days: 'Teacher training days',
  talks: 'Talks'
};

/** What a trainer delivers, in words. */
export const offersInWords = (offers: readonly string[]): string =>
  offers.map((o) => OFFER_WORDS[o] ?? o).join(', ');

/** A row of their checks: a safeguarding check, or training on our material ("material:<offer>"). */
export const materialOffer = (kind: string): string | null =>
  kind.startsWith('material:') ? kind.slice('material:'.length) : null;
