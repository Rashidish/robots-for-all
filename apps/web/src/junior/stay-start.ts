// Runs on every page (BaseLayout) while Junior is switched on (junior-tab JT-15; stay.ts).
import { STAY_KEY, stayAction } from './stay';

const body = document.body;
const home = body.dataset['juniorStay'];
if (home) {
  try {
    const store = window.localStorage;
    const action = stayAction(store.getItem(STAY_KEY) === '1', {
      path: window.location.pathname,
      junior: body.hasAttribute('data-junior'),
      bare: body.hasAttribute('data-bare')
    });
    if (action === 'remember') store.setItem(STAY_KEY, '1');
    if (action === 'back') window.location.replace(home);
    // The grown-ups' ways out (behind the gate) forget it before they leave.
    document.addEventListener('click', (event) => {
      const link = (event.target as Element | null)?.closest?.('[data-leave-junior]');
      if (link) store.removeItem(STAY_KEY);
    });
  } catch {
    // Storage blocked: the phone can't remember Junior, so nothing is kept or changed.
  }
}
