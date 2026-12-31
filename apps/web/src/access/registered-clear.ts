// Taking the "registered" cookie away (ADR-0032, AP-a3b): when the last session on this phone ends
// (an adult signs out, the last learner leaves) and no evaluation pass is kept, the phone asks
// /db/ to clear rfa_reg, so the library pages past the tries are refused by the server again.
// While someone else is still signed in here, the cookie stays, as the page's own gate does.
import { nobodyHere } from './kept-here';
import { passOpen } from './evaluation-open';

/** Clears the cookie when nobody is registered here any more; never throws. */
export async function forgetRegisteredIfNobody(
  deps: {
    nobody?: () => Promise<boolean>;
    pass?: () => boolean;
    post?: typeof fetch;
  } = {}
): Promise<boolean> {
  try {
    if ((deps.pass ?? (() => passOpen()))()) return false;
    if (!(await (deps.nobody ?? (() => nobodyHere()))())) return false;
    await (deps.post ?? fetch)('/db/registered/clear', { method: 'POST' });
    return true;
  } catch {
    return false;
  }
}
