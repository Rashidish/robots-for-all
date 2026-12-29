// The phone's side of Nugget tries for a signed-in learner (nuggets NG-d1): each run on a Nugget
// page or in the editor is counted in the learner's own tally and sent with their own session
// when there is a connection (sync.ts); so are timed tries' best times this week (week-times.ts,
// NG-e3b1). Nobody signed in on this phone: nothing is kept or sent.
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import type { NuggetResult } from './progress';
import { noteRun, sendTries, type Goals } from './sync';
import { noteTime, sendTimes } from './week-times';

export async function countForLearner(
  id: string,
  add: (prev: NuggetResult) => NuggetResult,
  goals: (r: NuggetResult) => Goals
): Promise<void> {
  try {
    const learner = currentLearner(window.sessionStorage, Date.now());
    if (!learner) return;
    noteRun(window.localStorage, learner, id, add, goals);
    if (!navigator.onLine) return;
    const live = await liveSessions(browserStore(), Date.now() / 1000);
    const me = live.find((s) => s.learnerId === learner);
    if (me) await sendTries(window.localStorage, me.learnerId, me.token, fetch);
  } catch {
    // Storage blocked or offline: the phone's own stars still show.
  }
}

/**
 * A finished timed try (NG-16) for a signed-in learner: their best this week is kept apart and
 * sent with their own session for the class board's *Fastest this week* (NG-e3b1).
 */
export async function timeForLearner(id: string, ms: number): Promise<void> {
  try {
    const learner = currentLearner(window.sessionStorage, Date.now());
    if (!learner) return;
    noteTime(window.localStorage, learner, id, ms);
    if (!navigator.onLine) return;
    const live = await liveSessions(browserStore(), Date.now() / 1000);
    const me = live.find((s) => s.learnerId === learner);
    if (me) await sendTimes(window.localStorage, me.learnerId, me.token, fetch);
  } catch {
    // Storage blocked or offline: the best time still shows on this phone.
  }
}
