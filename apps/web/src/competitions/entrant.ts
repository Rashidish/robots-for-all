// Who enters a competition from this phone (CPT-2): the learner using it now (their own session
// on this phone, ADR-0013), or else the signed-in adult (adults and teachers brackets).
import { browserClient } from '../account/client';
import { browserStore, currentLearner } from '../learner/sessions';

export interface Entrant {
  /** "learner:<id>" or "adult": entries are sent only with the session they were made with. */
  owner: string;
  token: string;
}

export async function whoEnters(): Promise<Entrant | null> {
  try {
    const learner = currentLearner(window.sessionStorage, Date.now());
    if (learner) {
      const s = (await browserStore().all()).find((x) => x.learnerId === learner);
      if (s && s.expiresAt * 1000 > Date.now())
        return { owner: `learner:${learner}`, token: s.token };
      return null;
    }
    const adult = await browserClient().session();
    return adult ? { owner: 'adult', token: adult.accessToken } : null;
  } catch {
    return null;
  }
}
