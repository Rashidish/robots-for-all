// Where to buy is for adults (robot-parts-next spec §2.6): it starts hidden and shows unless a
// child is using this phone now (their learner session, ADR-0013). Printed teacher pages show it.
import { currentLearner } from '../learner/sessions';

export function showWhereToBuy(root: ParentNode = document): void {
  let child = false;
  try {
    child = currentLearner(sessionStorage, Date.now()) !== null;
  } catch {
    // Storage blocked: no learner session can be active either.
  }
  if (child) return;
  for (const el of root.querySelectorAll<HTMLElement>('[data-buy]')) el.hidden = false;
}
