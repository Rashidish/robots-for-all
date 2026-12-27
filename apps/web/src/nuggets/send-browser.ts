// Sends Nugget stars from this phone for the learner signed in now (NG-2, NG-e2a; send.ts says
// how). Never throws: offline or signed out, the stars stay on the phone and go next time.
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import { addRun, EMPTY, starsOf, type NuggetGoals, type NuggetRun } from './progress';
import {
  afterSend,
  dropSent,
  learnerResults,
  queueStars,
  readQueue,
  writeLearnerResults,
  writeQueue,
  type PendingStars
} from './send';

function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The learner using this phone now and their token, or null. */
async function learnerNow(): Promise<{ id: string; token: string } | null> {
  try {
    const now = Date.now();
    const id = currentLearner(window.sessionStorage, now);
    if (!id) return null;
    const s = (await liveSessions(browserStore(), now / 1000)).find((x) => x.learnerId === id);
    return s ? { id, token: s.token } : null;
  } catch {
    return null;
  }
}

async function send(token: string, p: PendingStars): Promise<number | 'offline'> {
  try {
    const res = await fetch('/db/rest/v1/rpc/record_nugget_stars', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        p_nugget: p.nugget,
        p_stars: p.stars,
        p_size: p.size,
        p_solved_at: new Date(p.solvedAt).toISOString()
      })
    });
    return res.status;
  } catch {
    return 'offline';
  }
}

let sending = false;

/** Sends what waits for the learner signed in now. */
export async function sendWaitingStars(): Promise<void> {
  if (sending) return;
  sending = true;
  try {
    const who = await learnerNow();
    if (!who) return;
    for (const p of Object.values(readQueue(local())[who.id] ?? {})) {
      const status = await send(who.token, p);
      const what = afterSend(status);
      if (what === 'retry') return;
      writeQueue(local(), dropSent(readQueue(local()), who.id, p));
    }
  } finally {
    sending = false;
  }
}

/**
 * A run in the editor: when a learner is signed in now, their own result for the Nugget (kept
 * apart from the phone's, so a shared phone never mixes two children's goals) takes the run, and
 * its stars are queued for them and sent.
 */
export async function noteNuggetRun(nugget: string, run: NuggetRun, goals: NuggetGoals) {
  const who = await learnerNow();
  if (!who) return;
  const all = learnerResults(local());
  const mine = all[who.id] ?? {};
  const result = addRun(mine[nugget] ?? EMPTY, run, goals);
  writeLearnerResults(local(), { ...all, [who.id]: { ...mine, [nugget]: result } });
  const stars = starsOf(result, goals);
  if (stars < 1) return;
  const p: PendingStars = { nugget, stars, size: result.best, solvedAt: Date.now() };
  writeQueue(local(), queueStars(readQueue(local()), who.id, p));
  await sendWaitingStars();
}
