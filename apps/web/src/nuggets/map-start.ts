// The chapter map (NG-10): each level done, current, open or locked, from this phone's results
// (NG-2). A level opens once the one before it is tried, whatever its stars (NG-5): a locked
// level is never a dead end, the level before it is always one tap away. Without this script
// every level stays a link.
import { levelStates } from './chapter';
import { readResults } from './progress';

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

for (const map of document.querySelectorAll<HTMLElement>('[data-chapter]')) {
  const stops = [...map.querySelectorAll<HTMLElement>('[data-level]')];
  const states = levelStates(
    stops.map((s) => s.dataset['level'] ?? ''),
    readResults(store())
  );
  stops.forEach((stop, i) => {
    const state = states[i] ?? 'locked';
    stop.dataset['state'] = state;
    const link = stop.querySelector<HTMLAnchorElement>('a[data-href]');
    if (link) {
      if (state === 'locked') {
        link.removeAttribute('href');
        link.setAttribute('aria-disabled', 'true');
      } else link.setAttribute('href', link.dataset['href'] ?? '');
      if (state === 'current') link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
    const said = stop.querySelector<HTMLElement>('[data-state-words]');
    if (said) said.textContent = said.dataset[state] ?? '';
  });
}
