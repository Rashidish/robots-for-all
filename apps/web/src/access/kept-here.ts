// Signed out, work stays on the phone (access and profile AP-1, AP-a2c3; owner, 2026-12-30):
// My programs, My circuits, the simulator's run reports, Try it and story stars are kept on this
// phone only and nothing goes to the server; the editor and the lab say so, with a way to register
// to keep the work. Read from the phone only, like the gate, so it works offline and stays light.
import { adultKept, registeredHere } from './tiers';
import { liveSessionCount } from '../learner/session-count';

/** Is nobody registered on this phone (no adult's kept session, no live learner session)? */
export async function nobodyHere(
  storage: Pick<Storage, 'getItem'> | null = safeLocal(),
  learners: () => Promise<number> = () => liveSessionCount(Date.now() / 1000)
): Promise<boolean> {
  return !(await registeredHere({ adult: () => adultKept(storage), learners }));
}

function safeLocal(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
