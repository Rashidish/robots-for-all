// A solved Try it challenge handed in (machines spec TI-14, TI-c2c2; migration 0211): one small
// JSON file with the machine, its slider values, the target, the stars and the changes it took.
// The teacher opens it as a drawing of the machine at those settings (the snapshot, through
// Print this machine). Nothing about the learner goes in it.
import { KIND_DEFS, KINDS, type Kind } from '../../../../packages/sim/src/tryit';
import { handInId, type HandIn } from '../submit/outbox';
import { printLink } from './print';

export const CHALLENGE_FILE_FORMAT = 'robot-for-all-challenge';

export interface SolvedChallenge {
  challenge: string;
  kind: Kind;
  values: Record<string, number>;
  target: number;
  stars: number;
  changes: number;
}

const ID = /^[a-z]+(_[a-z]+)*$/;

/** The file handed in. */
export function challengeFile(s: SolvedChallenge): string {
  const values = Object.fromEntries(
    KIND_DEFS[s.kind].params.map((p) => [p.id, s.values[p.id] ?? p.min])
  );
  return JSON.stringify({ format: CHALLENGE_FILE_FORMAT, version: 1, ...s, values });
}

/** A handed-in challenge file, checked; null if it isn't one. */
export function readChallengeFile(input: unknown): SolvedChallenge | null {
  if (typeof input !== 'object' || input === null) return null;
  const f = input as Record<string, unknown>;
  if (f['format'] !== CHALLENGE_FILE_FORMAT || f['version'] !== 1) return null;
  const kind = f['kind'] as Kind;
  if (!KINDS.includes(kind)) return null;
  const challenge = f['challenge'];
  if (typeof challenge !== 'string' || !ID.test(challenge)) return null;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const raw = f['values'];
  if (typeof raw !== 'object' || raw === null) return null;
  const values: Record<string, number> = {};
  for (const p of KIND_DEFS[kind].params) {
    const v = (raw as Record<string, unknown>)[p.id];
    if (!num(v)) return null;
    values[p.id] = v;
  }
  const { target, stars, changes } = f;
  if (!num(target) || !num(stars) || !num(changes)) return null;
  return { challenge, kind, values, target, stars, changes };
}

/** The drawing of the machine at the handed-in settings. */
export const snapshotLink = (s: SolvedChallenge, base = '/machines/print/'): string =>
  printLink(base, s.kind, s.values);

/** The hand-in waiting in the learner's outbox: the file only, no notes, no photos. */
export async function challengeHandIn(
  learnerId: string,
  s: SolvedChallenge,
  description: string,
  at = new Date().toISOString()
): Promise<HandIn> {
  return {
    id: await handInId(learnerId, `challenge:${s.challenge}`, at),
    learner_id: learnerId,
    challenge: s.challenge,
    lesson: '',
    recorded_at: at,
    items: [],
    files: [
      {
        type: 'file',
        position: 8,
        text: challengeFile(s),
        meta: { source: 'editor', description: description.slice(0, 120) }
      }
    ],
    textSent: false,
    filesSent: []
  };
}
