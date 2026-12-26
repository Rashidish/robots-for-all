// Starts the open designs gate on a library page: the design shows only when the database
// says this person may open it (open designs OD-4, OD-5); otherwise a notice says why.
import { whoEnters } from '../competitions/entrant';
import { askGate } from './gate';

export async function start(gate: HTMLElement): Promise<void> {
  const who = await whoEnters();
  let store: Storage | null;
  try {
    store = window.localStorage;
  } catch {
    store = null;
  }
  const answer = await askGate(fetch, who?.token ?? null, store);
  const body = gate.querySelector<HTMLElement>('[data-od-body]');
  if (answer === 'open') {
    if (body) body.hidden = false;
  } else {
    const note = gate.querySelector<HTMLElement>(`[data-od-note="${answer}"]`);
    if (note) note.hidden = false;
  }
  gate.querySelector<HTMLElement>('[data-od-note="checking"]')?.setAttribute('hidden', '');
}
