// The phone's side of Nugget tries for a signed-in learner (nuggets NG-d1): each run on a Nugget
// page or in the editor is counted in the learner's own tally and sent with their own session
// when there is a connection (sync.ts). Nobody signed in on this phone: nothing is kept or sent.
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import type { NuggetResult } from './progress';
import { noteRun, noteWeekTime, sendTries, type Goals } from './sync';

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
 * A timed try on this week's Nugget (NG-e3b): kept as the learner's time for the class board's
 * Fastest this week and sent with their own session (after their tries and stars). Nobody signed
 * in: nothing is kept or sent, the phone's own best time still shows.
 */
export async function timeForLearner(id: string, ms: number): Promise<void> {
  try {
    const learner = currentLearner(window.sessionStorage, Date.now());
    if (!learner) return;
    noteWeekTime(window.localStorage, learner, id, ms);
    if (!navigator.onLine) return;
    const live = await liveSessions(browserStore(), Date.now() / 1000);
    const me = live.find((s) => s.learnerId === learner);
    if (me) await sendTries(window.localStorage, me.learnerId, me.token, fetch);
  } catch {
    // Storage blocked or offline: the time waits, or stays on the phone's own clock.
  }
}
