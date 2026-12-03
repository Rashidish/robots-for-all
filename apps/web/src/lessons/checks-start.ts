// Starts the before-and-after checks on a lesson page (IR-5): marks on the phone and keeps the
// score for the learner signed in on it (or for nobody, when no one is).
import { currentLearner, setCurrentLearner } from '../learner/sessions';
import { mark, NOBODY, readScores, saveScore, type Moment } from './checks';

const local = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

const fill = (text: string, values: Record<string, number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

for (const section of document.querySelectorAll<HTMLElement>('[data-check]')) {
  const lesson = section.dataset.check ?? '';
  const moment = (section.dataset.moment === 'after' ? 'after' : 'before') satisfies Moment;
  const answers = (section.dataset.answers ?? '').split(',').map(Number);
  const words = JSON.parse(section.dataset.words ?? '{}') as Record<string, string>;
  const form = section.querySelector('form');
  const message = section.querySelector<HTMLElement>('.check-message');
  if (!form || !message) continue;
  section.hidden = false;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const chosen = answers.map((_, i) => {
      const picked = form.querySelector<HTMLInputElement>(
        `input[name="check-${moment}-${i}"]:checked`
      );
      return picked ? Number(picked.value) : null;
    });
    if (chosen.includes(null)) {
      message.textContent = words.answerAll ?? '';
      return;
    }
    const now = Date.now();
    const learner = (() => {
      try {
        return currentLearner(window.sessionStorage, now);
      } catch {
        return null;
      }
    })();
    if (learner) setCurrentLearner(window.sessionStorage, learner, now);
    const who = learner ?? NOBODY;
    const score = mark(answers, chosen);
    const total = answers.length;
    saveScore(local, who, lesson, moment, score, total);
    const parts = [fill(words.score ?? '', { score, total })];
    const before = readScores(local, who, lesson)?.before;
    if (moment === 'after' && before !== undefined)
      parts.push(fill(words.was ?? '', { score: before }));
    parts.push((learner ? words.kept : words.notKept) ?? '');
    message.textContent = parts.join(' ');
  });
}
