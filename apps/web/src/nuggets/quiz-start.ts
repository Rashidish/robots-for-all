// A quiz Nugget's page (NG-i2b): Check marks each answer, keeps the go on the phone with the
// Nugget's other results and shows the stars again. Once every answer is right, Mix it up puts
// each question's choices in a new order for the third goal. Nothing leaves the phone (NG-2).
import { mixed, recordQuizRun } from './quiz';
import { paintStars } from './stars-start';

const form = document.querySelector<HTMLFormElement>('[data-quiz]');
if (form) {
  const id = form.closest<HTMLElement>('[data-nugget]')?.dataset['nugget'] ?? '';
  const said = form.querySelector<HTMLElement>('[data-quiz-said]');
  const mix = form.querySelector<HTMLButtonElement>('[data-quiz-mix]');
  let isMixed = false;

  const storage = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null; // storage blocked: the stars show for this visit only
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    let wrong = 0;
    for (const set of form.querySelectorAll<HTMLFieldSetElement>('[data-question]')) {
      const picked = set.querySelector<HTMLInputElement>('input:checked');
      const right = picked !== null && picked.value === set.dataset['answer'];
      if (!right) wrong++;
      const mark = set.querySelector<HTMLElement>('.mark');
      if (mark)
        mark.textContent = (right ? mark.dataset['markRight'] : mark.dataset['markWrong']) ?? '';
    }
    recordQuizRun(storage(), id, { right: wrong === 0, mixed: isMixed });
    if (said)
      said.textContent =
        wrong === 0
          ? (said.dataset['right'] ?? '')
          : (said.dataset['notYet'] ?? '').replace('{n}', String(wrong));
    if (mix) mix.hidden = wrong !== 0;
    paintStars();
  });

  mix?.addEventListener('click', () => {
    isMixed = true;
    for (const set of form.querySelectorAll<HTMLFieldSetElement>('[data-question]')) {
      const box = set.querySelector<HTMLElement>('.choices');
      const labels = [...(box?.querySelectorAll<HTMLElement>('label') ?? [])];
      for (const i of mixed(labels.map((_, k) => k))) box?.append(labels[i] as HTMLElement);
      for (const input of set.querySelectorAll<HTMLInputElement>('input')) input.checked = false;
      const mark = set.querySelector<HTMLElement>('.mark');
      if (mark) mark.textContent = '';
    }
    if (said) said.textContent = '';
    mix.hidden = true;
    form.querySelector<HTMLInputElement>('input')?.focus();
  });
}
