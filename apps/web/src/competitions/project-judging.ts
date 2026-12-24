// Event builder EV-88 (EV-SF-b2): project judging in the offline judge app. A judge opens the
// judge app once with a connection; the exhibition's projects and rubric are kept on the phone,
// and each project's scores wait on the phone until the database has them (score_stand). The
// database keeps one score per judge, project and criterion, so sending a project's scores
// twice saves them once; a newer save on the phone replaces the older one still waiting.
import type { Criterion, Exhibition, Stand } from './exhibition';
import { scorePayload } from './exhibition';

export const STANDS_STORE = 'rfa-judge-exhibitions-v1';
export const STAND_OUTBOX_STORE = 'rfa-judge-stand-outbox-v1';

export interface StandScore {
  competition: string;
  stand: string;
  /** Criterion id to points. */
  scores: Record<string, number>;
  judged_at: string;
  /** Set on the phone when the database refused it: why. */
  problem?: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function read<T>(store: Store | undefined, key: string, fallback: T): T {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(store: Store | undefined, key: string, value: unknown): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return store !== undefined;
  } catch {
    return false;
  }
}

/** Whether this adult may score projects here now (the database checks the same again). */
export const judgeable = (ex: Exhibition | null): ex is Exhibition =>
  !!ex && ex.on && ex.can_judge && ex.criteria.length > 0 && !ex.published && !ex.locked;

/**
 * What the phone keeps of an exhibition for judging offline: the projects without marks or
 * votes (a judge needs only names, places and their own scores).
 */
export function forJudging(ex: Exhibition): Exhibition {
  return {
    ...ex,
    stands: ex.stands.map((s) => ({
      ...s,
      mark: null,
      final: null,
      computed: null,
      moderated: null,
      judges: null,
      votes: null,
      band: null
    })),
    teams: []
  };
}

export const keptExhibition = (store: Store | undefined, id: string): Exhibition | null =>
  read<Record<string, Exhibition>>(store, STANDS_STORE, {})[id] ?? null;

export function keepExhibition(store: Store | undefined, ex: Exhibition): void {
  const all = read<Record<string, Exhibition>>(store, STANDS_STORE, {});
  all[ex.id] = forJudging(ex);
  write(store, STANDS_STORE, all);
}

const allWaiting = (store: Store | undefined): StandScore[] =>
  read<StandScore[]>(store, STAND_OUTBOX_STORE, []);

/** The project scores waiting on this phone for one event. */
export const waitingStandScores = (store: Store | undefined, competition: string): StandScore[] =>
  allWaiting(store).filter((s) => s.competition === competition);

/** Keeps a project's scores to send, replacing any still waiting for it; false if it can't. */
export const keepStandScore = (store: Store | undefined, score: StandScore): boolean =>
  write(store, STAND_OUTBOX_STORE, [
    ...allWaiting(store).filter((s) => s.stand !== score.stand),
    score
  ]);

/** Drops a waiting project score (the judge removes one the database refused). */
export const dropStandScore = (store: Store | undefined, stand: string): boolean =>
  write(
    store,
    STAND_OUTBOX_STORE,
    allWaiting(store).filter((s) => s.stand !== stand)
  );

/**
 * The judge's form for a project: what waits on the phone, else what the database has, criterion
 * id to the typed text.
 */
export function judgeForm(
  stand: Stand,
  criteria: readonly Criterion[],
  waiting: readonly StandScore[]
): Record<string, string> {
  const mine = waiting.find((w) => w.stand === stand.id)?.scores ?? stand.my_scores ?? {};
  return Object.fromEntries(
    criteria.map((c) => [c.id, mine[c.id] === undefined ? '' : String(mine[c.id])])
  );
}

/** A project's scores to keep from the form, or null when one is out of range or none typed. */
export function standScore(
  competition: string,
  stand: string,
  form: Record<string, string | number | null>,
  criteria: readonly Criterion[],
  at: Date = new Date()
): StandScore | null {
  const scores = scorePayload(form, criteria);
  if (!scores || Object.keys(scores).length === 0) return null;
  return { competition, stand, scores, judged_at: at.toISOString() };
}

/** Where a project stands for this judge: waiting to send, refused, scored, or not yet. */
export function standState(
  stand: Stand,
  waiting: readonly StandScore[]
): 'waiting' | 'problem' | 'scored' | 'none' {
  const w = waiting.find((x) => x.stand === stand.id);
  if (w) return w.problem ? 'problem' : 'waiting';
  return stand.my_scores && Object.keys(stand.my_scores).length > 0 ? 'scored' : 'none';
}

/**
 * Sends the waiting project scores one by one. A sent one leaves the phone and is written into
 * the kept exhibition as the judge's own. One the database refuses (locked, published, not a
 * judge) stays with the reason and is not sent again until the judge saves it again or removes
 * it; offline, everything waits.
 */
export async function sendStandScores(
  store: Store | undefined,
  competition: string,
  token: string,
  doFetch: typeof fetch
): Promise<{ sent: number; left: number; signedOut?: boolean }> {
  let sent = 0;
  for (const score of waitingStandScores(store, competition).filter((s) => !s.problem)) {
    let res: Response;
    try {
      res = await doFetch('/db/rest/v1/rpc/score_stand', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_stand: score.stand, p_scores: score.scores })
      });
    } catch {
      break; // offline: try again later
    }
    if (res.status === 401)
      return { sent, left: waitingStandScores(store, competition).length, signedOut: true };
    if (res.status >= 500 || res.status === 429) break;
    if (res.ok) {
      dropStandScore(store, score.stand);
      const ex = keptExhibition(store, competition);
      if (ex) {
        keepExhibition(store, {
          ...ex,
          stands: ex.stands.map((s) =>
            s.id === score.stand ? { ...s, my_scores: { ...score.scores } } : s
          )
        });
      }
      sent++;
    } else {
      const reply = (await res.json().catch(() => ({}))) as { message?: string };
      write(
        store,
        STAND_OUTBOX_STORE,
        allWaiting(store).map((s) =>
          s.stand === score.stand ? { ...s, problem: reply.message ?? res.statusText } : s
        )
      );
    }
  }
  return { sent, left: waitingStandScores(store, competition).length };
}
