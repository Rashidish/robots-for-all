// Print poster (badge wall spec BW-4; APR-18 on the learner's own wall): the poster is drawn on
// the page only while printing, printed from this phone on A4, and counted as one anonymous print
// (paper use). Nothing is sent with a name and nothing is kept. Shared by the parent's view of a
// child's wall and the learner's own wall; the poster itself is BadgePoster.svelte.
import { countPoster } from './poster-count';

/** Shows the poster (`set(true)`), opens the print dialog, and hides it again after printing. */
export function printPoster(set: (printing: boolean) => void): void {
  set(true);
  document.body.classList.add('printing-poster');
  const done = () => {
    document.body.classList.remove('printing-poster');
    set(false);
    removeEventListener('afterprint', done);
  };
  addEventListener('afterprint', done);
  // Let the poster render before the print dialog opens.
  requestAnimationFrame(() => {
    countPoster('badge-wall', 'A4');
    window.print();
  });
}
