// Opening an issue in the browser (TB-10, TB-18): the month from the address, the reader's
// session, the issue from /db/ or the copy kept on this device, and the issue marked collected.
// Shared by the flipbook and the text-only view.
import { whoEnters } from '../competitions/entrant';
import {
  type BuildIssue,
  collect,
  fetchNames,
  loadIssue,
  namesLearners,
  monthFromAddress,
  specialFromAddress,
  withNames
} from './reader';

export type Opened =
  | { state: 'ready'; issue: BuildIssue; offline: boolean }
  | { state: 'signed-out' | 'missing' | 'forbidden'; issue: null; offline: boolean };

export async function openIssue(lang: string): Promise<Opened> {
  const month = monthFromAddress(location.pathname, location.search);
  const special = specialFromAddress(location.pathname, location.search);
  if (!month) return { state: 'missing', issue: null, offline: false };
  const reader = await whoEnters();
  const cache = 'caches' in window ? window.caches : null;
  const got = await loadIssue(fetch, reader?.token ?? null, month, special, lang, cache);
  if (got.forbidden) return { state: 'forbidden', issue: null, offline: false };
  if (!got.issue)
    return { state: reader ? 'missing' : 'signed-out', issue: null, offline: got.offline };
  try {
    collect(window.localStorage, month, special);
  } catch {
    // Storage blocked: the shelf just won't mark it.
  }
  // TB-f2: first names only online, opened for this reading and never kept on the device.
  if (!got.offline && reader?.token && namesLearners(got.issue)) {
    const names = await fetchNames(fetch, reader.token, got.issue);
    return { state: 'ready', issue: withNames(got.issue, names), offline: false };
  }
  return { state: 'ready', issue: got.issue, offline: got.offline };
}

/** The text-only view's address: this issue's address with ?view=text. */
export function textAddress(): string {
  const q = new URLSearchParams(location.search);
  q.set('view', 'text');
  return `${location.pathname}?${q.toString()}`;
}

/** This issue's address in another view: the Booklet to print or page order (TB-19). */
export function viewAddress(view: 'booklet' | 'pages'): string {
  const q = new URLSearchParams(location.search);
  q.set('view', view);
  return `${location.pathname}?${q.toString()}`;
}

/** The Booklet to print's address: this issue's address with ?view=booklet (TB-19). */
export function bookletAddress(): string {
  return viewAddress('booklet');
}

/** The magazine's address from the text-only view. */
export function magazineAddress(): string {
  const q = new URLSearchParams(location.search);
  q.delete('view');
  const s = q.toString();
  return `${location.pathname}${s ? `?${s}` : ''}`;
}
