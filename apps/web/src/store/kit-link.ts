// Kit store KS-a2 (spec KS-10): "Get the parts as a kit" on lesson and recipe pages shows only
// while the store is on (the page is built with it) and never while a learner is signed in on
// this phone. No account code and no request: it only reads the learner marker of this tab.
import { learnerHere } from './cart';

function tab(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
if (!learnerHere(tab()))
  for (const el of document.querySelectorAll<HTMLElement>('[data-kit-link]')) el.hidden = false;
