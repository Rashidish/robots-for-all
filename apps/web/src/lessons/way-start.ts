// The Lessons page's two ways in (learn your way LW-1 to LW-3): the two big buttons until the first
// choice, then a two-part switch; the chosen list shows, the other hides. The choice is kept on
// this phone and, when someone is signed in, on their profile; before any choice, the profile's
// default (a learner in a school class For School, families and adults For You, teachers both
// buttons). Without JavaScript both lists show and the buttons jump to them.
import { loadWay, saveWay, type Way } from './way';
import { accountWay, saveAccountWay } from './way-account';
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
  const onPhone = loadWay(phoneStore());
  show(onPhone);
  if (!onPhone) {
    void accountWay().then((a) => {
      if (!a || loadWay(phoneStore())) return;
      if (a.chosen) saveWay(phoneStore(), a.chosen);
      show(a.chosen ?? a.default);
    });
  }
  for (const b of ways.querySelectorAll<HTMLAnchorElement>('[data-way]')) {
    b.addEventListener('click', (e) => {
      const way = b.dataset['way'] === 'you' ? 'you' : 'school';
      e.preventDefault();
      saveWay(phoneStore(), way);
      show(way);
      void saveAccountWay(way);
    });
  }
}
