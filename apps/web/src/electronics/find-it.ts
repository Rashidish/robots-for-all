// "Find it" on an Electronics map (board-care spec MB-3): a question at a time; the learner taps a
// part on the picture or in the list, and it ticks when it is the right one. While Find it runs,
// a tap answers the question instead of opening the part's card. Nothing is saved or sent.

export type FindResult = 'right' | 'wrong' | 'done';

/** The answer to a tap on part `tapped` while question `at` (from 0) is asked. */
export function findAnswer(answers: readonly number[], at: number, tapped: number): FindResult {
  if (answers[at] !== tapped) return 'wrong';
  return at + 1 >= answers.length ? 'done' : 'right';
}

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');

/** Wires every map's Find it box (hidden in the HTML, so nothing shows without JavaScript). */
export function setupFindIt(root: ParentNode): void {
  for (const box of root.querySelectorAll<HTMLElement>('[data-find]')) {
    const map = box.closest('details');
    const start = box.querySelector<HTMLButtonElement>('[data-find-start]');
    const stop = box.querySelector<HTMLButtonElement>('[data-find-stop]');
    const question = box.querySelector<HTMLElement>('[data-find-q]');
    const status = box.querySelector<HTMLElement>('[data-find-status]');
    const words = JSON.parse(
      box.querySelector<HTMLElement>('[data-find-words]')?.dataset['findWords'] ?? '{}'
    ) as Record<string, string>;
    const questions = [...box.querySelectorAll('.find-questions li')].map((li) => li.textContent);
    const answers = (box.dataset['find'] ?? '').split(',').map(Number);
    if (!map || !start || !stop || !question || !status || questions.length !== answers.length)
      continue;
    box.hidden = false;
    let at = -1;
    const ask = () => {
      question.textContent = `${fill(words['progress'] ?? '', {
        n: String(at + 1),
        total: String(answers.length)
      })} ${questions[at] ?? ''}`;
    };
    const end = () => {
      at = -1;
      map.classList.remove('finding');
      stop.hidden = true;
      start.hidden = false;
    };
    start.addEventListener('click', () => {
      at = 0;
      map.classList.add('finding');
      status.textContent = '';
      start.hidden = true;
      stop.hidden = false;
      ask();
      question.scrollIntoView({ block: 'nearest' });
    });
    stop.addEventListener('click', () => {
      question.textContent = '';
      status.textContent = '';
      end();
      start.focus();
    });
    // Capturing, so the part's card doesn't open while a question is asked.
    map.addEventListener(
      'click',
      (event) => {
        if (at < 0) return;
        const part = (event.target as Element | null)?.closest<HTMLElement>('a[data-n]');
        if (!part) return;
        event.preventDefault();
        event.stopPropagation();
        const result = findAnswer(answers, at, Number(part.dataset['n']));
        if (result === 'wrong') {
          status.textContent = words['wrong'] ?? '';
          return;
        }
        if (result === 'done') {
          status.textContent = `${words['right'] ?? ''} ${words['done'] ?? ''}`;
          question.textContent = '';
          end();
          return;
        }
        status.textContent = words['right'] ?? '';
        at += 1;
        ask();
      },
      true
    );
  }
}
