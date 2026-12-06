// Starts the print counter on a page that has something to print (PrintButton with `count`, or a
// download link with data-count-kind). The browser's own print (beforeprint) counts too, so the
// Print button needs no listener of its own: it calls window.print(), which fires beforeprint.
import { type PrintKind, estimateSheets, queuePrint, sendQueue, today } from './prints';

const store = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
const session = (() => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
})();
const send = () => void sendQueue(store, (...a) => fetch(...a), session);

/** Sheets of paper: given by the page, else estimated from what prints (paper use PU-1). */
function sheetsOf(el: HTMLElement): number {
  const n = Number(el.dataset['countSheets']);
  if (Number.isInteger(n) && n >= 1) return Math.min(200, n);
  const main = document.querySelector('main') ?? document.body;
  return estimateSheets(main.innerText.length, main.querySelectorAll('img, svg').length);
}

function add(el: HTMLElement, kind?: string) {
  const d = el.dataset;
  if (!d['countItem'] || !(kind ?? d['countKind'])) return;
  queuePrint(store, {
    item: d['countItem'],
    kind: (kind ?? d['countKind']) as PrintKind,
    language: d['countLanguage'] ?? document.documentElement.lang ?? 'en',
    grades: (d['countGrades'] ?? '').split(',').filter(Boolean).map(Number),
    day: today(),
    sheets: sheetsOf(el)
  });
  if (navigator.onLine) send();
}

const page = document.querySelector<HTMLElement>('[data-count-print]');
let last = 0;
if (page) {
  window.addEventListener('beforeprint', () => {
    // One print, even if a browser fires beforeprint twice.
    if (Date.now() - last < 2000) return;
    last = Date.now();
    add(page);
  });
}
for (const a of document.querySelectorAll<HTMLElement>('a[data-count-kind]')) {
  a.addEventListener('click', () => add(a));
}
window.addEventListener('online', send);
if (navigator.onLine) send();
