// Starts the device and use counts on every page while the site switch use_counts is on
// (BaseLayout renders data-use-counts then). Robots and pages fetched without the app running
// are not counted: this only runs in a real browser, and not under automation.
import { noteVisit, pageUse, sendUse } from './use';

const get = (f: () => Storage): Storage | null => {
  try {
    return f();
  } catch {
    return null;
  }
};
const store = get(() => window.localStorage);
const session = get(() => window.sessionStorage);

if (!navigator.webdriver) {
  // Someone signed in on this phone (the keys prints.ts whoHint reads); nothing else about them.
  let signedIn = false;
  try {
    signedIn = Boolean(session?.getItem('rfa-learner-now') || store?.getItem('rfa-session'));
  } catch {
    // Blocked storage: counted as signed out.
  }
  noteVisit(store, pageUse(location.pathname), signedIn);
  const send = () => void sendUse(store, (...a) => fetch(...a), signedIn);
  if (navigator.onLine) send();
  window.addEventListener('online', send);
}
