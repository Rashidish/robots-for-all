// The stars on the Nugget pages (NG-3): read from this phone (NG-2) and shown next to each Nugget.
// Nothing is locked: every Nugget opens whatever its stars (NG-5).
import { chapterDone, nextLevel } from './chapters';
import { goalsReached, readResults, starsOf } from './progress';
import { weeklyNugget } from './replay';
import { tryItGoals } from './machines';
import { readStars } from '../tryit/challenge';

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Shows this phone's stars and goals on every Nugget on the page; again after a lab check. */
export function paintStars(): void {
  const results = readResults(store());
  const tryIt = readStars(store());
  for (const el of document.querySelectorAll<HTMLElement>('[data-nugget]'))
    paintOne(el, results, tryIt);
}

function paintOne(
  el: HTMLElement,
  results: ReturnType<typeof readResults>,
  tryIt: Record<string, number>
): void {
  const id = el.dataset['nugget'] ?? '';
  const goals = {
    world: el.dataset['world'] ?? '',
    maps: (el.dataset['maps'] ?? '').split(' ').filter(Boolean)
  };
  // A Machines Nugget (NG-i2) shows the stars its Try it challenge keeps on the phone.
  const challenge = el.dataset['tryit'];
  const result = challenge ? null : results[id];
  const tryItStars = challenge ? (tryIt[challenge] ?? 0) : 0;
  if (!result && tryItStars === 0) return;
  const reached = result ? goalsReached(result, goals) : tryItGoals(tryItStars);
  const stars = el.querySelector<HTMLElement>('[data-stars]');
  if (stars) {
    const n = result ? starsOf(result, goals) : tryItStars;
    const words = stars.dataset['words'] ?? '{n}';
    // Adults and teachers: a done tick once it works; children: 1–3 stars (NG-3).
    if (stars.dataset['ticks'] === 'true') stars.textContent = reached.works ? `✓ ${words}` : '';
    else
      stars.textContent =
        n > 0 ? `${'★'.repeat(n)}${'☆'.repeat(3 - n)} ${words.replace('{n}', String(n))}` : '';
    stars.dataset['count'] = String(n);
  }
  for (const goal of el.querySelectorAll<HTMLElement>('[data-goal]')) {
    const done = reached[goal.dataset['goal'] as keyof typeof reached] === true;
    goal.dataset['done'] = String(done);
    const mark = goal.querySelector<HTMLElement>('[data-mark]');
    if (mark) mark.textContent = done ? '✓' : '○';
    const said = goal.querySelector<HTMLElement>('[data-said]');
    if (said) said.textContent = (done ? said.dataset['done'] : said.dataset['notYet']) ?? '';
  }
}

paintStars();

// A chapter's path (NG-10): mark the first level without its three goals as "next". Only a mark:
// every level still opens (NG-5).
for (const path of document.querySelectorAll<HTMLElement>('[data-path]')) {
  const levels = [...path.querySelectorAll<HTMLElement>('[data-nugget]')];
  const count = new Map(levels.map((el) => [el.dataset['nugget'] ?? '', el]));
  const starsOn = (id: string) =>
    Number(count.get(id)?.querySelector<HTMLElement>('[data-stars]')?.dataset['count'] ?? 0);
  const next = nextLevel([...count.keys()], starsOn);
  const el = next === null ? undefined : count.get(next);
  if (el) {
    el.dataset['next'] = 'true';
    el.setAttribute('aria-current', 'step');
    el.querySelector<HTMLElement>('[data-next-word]')?.removeAttribute('hidden');
  }
}

// The chapter's badge (NG-10): earned on this phone once every level works (NG-2).
const badge = document.querySelector<HTMLElement>('[data-chapter-badge]');
const path = document.querySelector<HTMLElement>('[data-path]');
if (badge && path) {
  const counts = [...path.querySelectorAll<HTMLElement>('[data-nugget]')].map((el) =>
    Number(el.querySelector<HTMLElement>('[data-stars]')?.dataset['count'] ?? 0)
  );
  if (chapterDone(counts)) {
    badge.dataset['earned'] = 'true';
    badge.querySelector('[data-badge-todo]')?.setAttribute('hidden', '');
    badge.querySelector('[data-badge-earned]')?.removeAttribute('hidden');
  }
}

// The weekly Nugget (NG-16): the same one on every phone this week, worked out here so it works
// offline and turns over on Monday without a new build.
const weekly = document.querySelector<HTMLElement>('[data-weekly]');
if (weekly) {
  const items = [...weekly.querySelectorAll<HTMLElement>('[data-weekly-id]')];
  const pick = weeklyNugget(
    items.map((el) => el.dataset['weeklyId'] ?? ''),
    Date.now()
  );
  const chosen = items.find((el) => el.dataset['weeklyId'] === pick);
  if (chosen) {
    chosen.removeAttribute('hidden');
    weekly.removeAttribute('hidden');
  }
}
