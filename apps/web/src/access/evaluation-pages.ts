// The evaluation pass's own pages (access and profile AP-b6b): the guided tour and the sample
// report show their content only while a pass is kept on this phone; otherwise they point to the
// private link. The figures are made up, so hiding them is about not confusing other visitors.
import { keptPass } from './evaluation';

/** Show `[data-evaluation-only]` and hide `[data-evaluation-none]` when a pass is kept. */
export function revealForPass(doc: Document = document): boolean {
  let store: Storage | null = null;
  try {
    store = localStorage;
  } catch {
    // Storage blocked: no pass can be kept.
  }
  const open = keptPass(store) !== null;
  doc.querySelectorAll<HTMLElement>('[data-evaluation-only]').forEach((el) => {
    el.hidden = !open;
  });
  doc.querySelectorAll<HTMLElement>('[data-evaluation-none]').forEach((el) => {
    el.hidden = open;
  });
  return open;
}
