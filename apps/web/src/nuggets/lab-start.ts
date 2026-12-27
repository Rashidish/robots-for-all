// A lab Nugget's page (NG-i1): each time the lab on the page says its circuit meets the goal
// (CircuitLab's `rfa-lab-works`), the check is kept on the phone with the Nugget's wires and
// warnings, and the stars and goals are shown again. Nothing leaves the phone (NG-2).
import { LAB_WORKS_EVENT, recordLabRun, type LabRun } from './lab';
import { paintStars } from './stars-start';

const page = document.querySelector<HTMLElement>('[data-lab-short]');
if (page) {
  const id = page.dataset['nugget'] ?? '';
  const short = Number(page.dataset['labShort'] ?? 0);
  document.addEventListener(LAB_WORKS_EVENT, (event) => {
    const run = (event as CustomEvent<LabRun>).detail;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // storage blocked: the stars show for this visit only
    }
    recordLabRun(storage, id, run, short);
    paintStars();
  });
}
