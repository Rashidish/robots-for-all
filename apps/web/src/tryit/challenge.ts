// Try it challenges on the page (machines spec §14, TI-10 to TI-13): the stars kept on the
// device, the target as words, hints after two tries and a teacher's same target for the class.
// Pure, so it is tested without a browser; the rules themselves are in packages/sim/src/tryit.ts.
import type { Challenge } from '../../../../packages/sim/src/tryit';

/** Best stars per challenge, kept on this device only (accounts sync comes with TI-c). */
export const STARS_KEY = 'rfa-tryit-stars';
/** How long the machine runs on target before a challenge counts as solved (TI-11). */
export const HOLD_SECONDS = 1;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readStars(store: Store | null): Record<string, number> {
  try {
    const raw = JSON.parse(store?.getItem(STARS_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).filter(
        (e): e is [string, number] =>
          typeof e[1] === 'number' && Number.isInteger(e[1]) && e[1] >= 1 && e[1] <= 3
      )
    );
  } catch {
    return {};
  }
}

/** Keeps the best stars for a challenge; a worse go never takes stars away. */
export function saveStars(store: Store | null, id: string, stars: number): Record<string, number> {
  const all = readStars(store);
  if (stars > (all[id] ?? 0)) all[id] = stars;
  try {
    store?.setItem(STARS_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked or full: the stars hold for this visit.
  }
  return all;
}

/** The target as it is written in the goal: 0.7 as "70" for a percentage, else up to 2 places. */
export function targetText(c: Challenge, target: number): string {
  const v = c.percent ? target * 100 : target;
  return String(Math.round(v * 100) / 100);
}

/** How many hints to show: none for the first two tries, then one more each try (TI-13). */
export function hintsToShow(c: Challenge, tries: number): number {
  return tries < 2 ? 0 : Math.min(c.hints, tries - 1);
}

/** The words keys of the hints, in order. */
export const hintKey = (c: Challenge, i: number): string =>
  `tryit_ch_${c.id}_hint_${['one', 'two', 'three'][i] ?? 'one'}`;

/** A teacher's same target for the class (TI-10), from the page's address. */
export function fixedTarget(
  search: string,
  challenges: readonly Challenge[]
): { id: string; target: number } | null {
  const q = new URLSearchParams(search);
  const id = q.get('tryit');
  const target = Number(q.get('target'));
  const c = challenges.find((x) => x.id === id);
  if (!c || !c.targets.includes(target)) return null;
  return { id: c.id, target };
}

/** The link that gives the whole class the same target. */
export function classLink(href: string, id: string, target: number): string {
  const url = new URL(href);
  url.searchParams.set('tryit', id);
  url.searchParams.set('target', String(target));
  url.hash = 'tryit-title';
  return url.toString();
}
