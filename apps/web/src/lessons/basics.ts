// "Do Microcontroller basics first" (electronics spec EL-10). Coding lessons point learners to
// p2-mcu-01 until they have finished it. Signed-out learners mark it done on this device (a
// flag, no personal data); signed-in records and the teacher's mark come with E-6. Never blocks.
export const BASICS_LESSON = 'p2-mcu-01';
export const BASICS_FLAG = 'rfa-mcu-basics-done';

/** Does this lesson show the note? Every lesson with hardware or a starter program, but p2-mcu-01. */
export const needsBasics = (lesson: {
  id: string;
  hardware: string;
  starter_program: string | null;
}): boolean =>
  lesson.id !== BASICS_LESSON && (lesson.hardware !== 'none' || lesson.starter_program !== null);

/** Has this device marked Microcontroller basics done? Blocked storage counts as not done. */
export function basicsDone(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(BASICS_FLAG) === '1';
  } catch {
    return false;
  }
}

export function markBasicsDone(storage: Pick<Storage, 'setItem'> | null): boolean {
  try {
    storage?.setItem(BASICS_FLAG, '1');
    return storage !== null;
  } catch {
    return false;
  }
}

/** Shows the note (hidden in the HTML) unless done; wires the "I've finished" button. */
export function setupBasics(root: ParentNode, storage: Storage | null): void {
  const done = basicsDone(storage);
  for (const note of root.querySelectorAll<HTMLElement>('[data-basics-note]')) note.hidden = done;
  for (const box of root.querySelectorAll<HTMLElement>('[data-basics-done]')) {
    const button = box.querySelector<HTMLButtonElement>('button');
    const saved = box.querySelector<HTMLElement>('[data-basics-saved]');
    if (!button || !saved) continue;
    box.hidden = false;
    button.hidden = done;
    saved.hidden = !done;
    button.addEventListener('click', () => {
      if (!markBasicsDone(storage)) return;
      button.hidden = true;
      saved.hidden = false;
      saved.focus();
    });
  }
}

/**
 * For a learner signed in on this tab (electronics spec EL-10): asks the database whether their
 * teacher marked Microcontroller basics taught on paper, or they recorded its sheet. When it says
 * yes, the device remembers it too. Offline or signed out, it changes nothing.
 */
export async function learnerBasicsDone(deps: {
  learnerId: string | null;
  token: (learnerId: string) => Promise<string | null>;
  fetch: typeof fetch;
}): Promise<boolean> {
  if (!deps.learnerId) return false;
  try {
    const token = await deps.token(deps.learnerId);
    if (!token) return false;
    const res = await deps.fetch('/db/rest/v1/rpc/my_basics_done', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: '{}'
    });
    return res.ok && (await res.json()) === true;
  } catch {
    return false;
  }
}
