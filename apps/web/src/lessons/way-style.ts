// The learning style setting (learn your way LW-17): the profile's way into lessons, shown on the
// account page and the learner's own page once someone is signed in on this phone. Choosing one
// keeps it on the profile and the phone, so the Lessons page opens on it.
import { loadWay, saveWay } from './way';
import { accountWay, saveAccountWay } from './way-account';
import { phoneStore } from '../parts/have';

const box = document.querySelector<HTMLFieldSetElement>('[data-learning-style]');

if (box) {
  void accountWay().then((a) => {
    if (!a) return;
    const way = a.chosen ?? loadWay(phoneStore()) ?? a.default;
    for (const r of box.querySelectorAll<HTMLInputElement>('input[name="learning-style"]')) {
      r.checked = r.value === way;
      r.addEventListener('change', () => {
        if (!r.checked) return;
        const chosen = r.value === 'you' ? 'you' : 'school';
        saveWay(phoneStore(), chosen);
        void saveAccountWay(chosen);
      });
    }
    box.hidden = false;
  });
}
