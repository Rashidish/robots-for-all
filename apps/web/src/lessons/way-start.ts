// The Lessons page's two ways in (learn your way LW-1, LW-2): the two big buttons until the first
// choice, then a two-part switch; the chosen list shows, the other hides. Without JavaScript both
// lists show and the buttons jump to them.
import { loadWay, saveWay, type Way } from './way';
import { phoneStore } from '../parts/have';

const ways = document.querySelector<HTMLElement>('[data-ways]');
const lists = [...document.querySelectorAll<HTMLElement>('[data-way-list]')];

function show(way: Way | null) {
  if (!ways) return;
  ways.classList.toggle('chosen', way !== null);
  for (const b of ways.querySelectorAll<HTMLAnchorElement>('[data-way]'))
    b.setAttribute('aria-current', String(b.dataset['way'] === way));
  // Before the first choice the page reads as it always has: For School's list.
  for (const list of lists) list.hidden = list.dataset['wayList'] !== (way ?? 'school');
}

if (ways) {
  show(loadWay(phoneStore()));
  for (const b of ways.querySelectorAll<HTMLAnchorElement>('[data-way]')) {
    b.addEventListener('click', (e) => {
      const way = b.dataset['way'] === 'you' ? 'you' : 'school';
      e.preventDefault();
      saveWay(phoneStore(), way);
      show(way);
    });
  }
}
