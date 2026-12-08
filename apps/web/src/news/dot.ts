// Checks for a new issue from a signed-in page (the learner's page, the account page) and shows
// the dot in the bottom menu at once. Loaded on demand; quiet when offline or signed out.
import { whoEnters } from '../competitions/entrant';
import { checkLatest, showDot } from './news';

export async function checkNews() {
  try {
    const reader = await whoEnters();
    if (!reader) return;
    await checkLatest(fetch, reader, localStorage);
    if (showDot(localStorage)) document.documentElement.dataset['news'] = 'new';
  } catch {
    // Storage blocked: no dot.
  }
}
