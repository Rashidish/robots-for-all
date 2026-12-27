// In the browser: a Nugget's stars waited for the learner signed in on this phone, if any, and sent
// now when there is a connection (nuggets NG-e2a, see ./sync.ts). Nobody signed in: the stars stay
// on the phone only, as before.
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import { queueNuggetStars, sendNuggetStars } from './sync';

function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Keeps a Nugget's stars with the signed-in learner's account; never throws. */
export async function keepNuggetStars(
  nugget: string,
  stars: number,
  size: number | null
): Promise<void> {
  if (stars < 1) return;
  try {
    const id = currentLearner(window.sessionStorage, Date.now());
    if (!id) return;
    const live = await liveSessions(browserStore(), Date.now() / 1000);
    const me = live.find((s) => s.learnerId === id);
    if (!me) return;
    queueNuggetStars(local(), me.learnerId, nugget, stars, size, new Date().toISOString());
    if (navigator.onLine) await sendNuggetStars(local(), me.learnerId, me.token, fetch);
  } catch {
    // No session store or storage here: the stars stay on the phone.
  }
}
