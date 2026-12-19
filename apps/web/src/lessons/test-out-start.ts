// Test out on For You (learn your way LW-11): marks the check on the phone; a pass keeps the next
// level as where you start (the phone, and the profile when signed in with a kit chosen). The
// answers themselves go nowhere.
import { testOutPassed } from './test-out';
import { saveStart } from './start-quiz';
import { loadKit } from './you-filters';
import { saveAccountStart } from './way-account';
import type { Level } from './levels';
import { phoneStore } from '../parts/have';

for (const box of document.querySelectorAll<HTMLElement>('[data-test-out]')) {
  const open = box.querySelector<HTMLButtonElement>('[data-test-out-open]');
  const form = box.querySelector<HTMLFormElement>('[data-test-out-form]');
  const pass = box.querySelector<HTMLElement>('[data-test-out-pass]');
  const fail = box.querySelector<HTMLElement>('[data-test-out-fail]');
  if (!open || !form) continue;
  box.hidden = false;
  open.addEventListener('click', () => {
    form.hidden = !form.hidden;
    open.setAttribute('aria-expanded', String(!form.hidden));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const answers = JSON.parse(form.dataset['answers'] ?? '[]') as number[];
    const data = new FormData(form);
    const given = answers.map((_, i) => {
      const v = data.get(`q${i}`);
      return v === null ? null : Number(v);
    });
    const ok = testOutPassed(
      answers.map((answer) => ({ q: '', choices: [], answer })),
      given
    );
    if (pass) pass.hidden = !ok;
    if (fail) fail.hidden = ok;
    if (!ok) return;
    const next = box.dataset['next'] as Level;
    form.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    saveStart(phoneStore(), next);
    const kit = loadKit(phoneStore());
    if (kit) void saveAccountStart(next, kit);
  });
}
