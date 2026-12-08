// My circuits (electronics lab EL-9): named circuits kept on this phone, like My programs in
// the code editor. Nothing is uploaded. A circuit can remember the program it runs with.
import { type Circuit, circuitProblems } from '../../../../packages/circuit/src/model';

export const CIRCUITS_KEY = 'rfa-lab-circuits';
/** At most this many, so the phone's storage isn't filled. */
export const MAX_CIRCUITS = 30;

export interface SavedCircuit {
  id: string;
  name: string;
  updated: number;
  circuit: Circuit;
  /** The code editor program it runs with, if any (its id in My programs). */
  program?: string;
}

/** The saved circuits, newest first; anything unreadable is left out. */
export function loadCircuits(storage: Pick<Storage, 'getItem'> | undefined): SavedCircuit[] {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(CIRCUITS_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (c): c is SavedCircuit =>
          typeof c === 'object' &&
          c !== null &&
          typeof (c as SavedCircuit).id === 'string' &&
          typeof (c as SavedCircuit).name === 'string' &&
          typeof (c as SavedCircuit).updated === 'number' &&
          circuitProblems((c as SavedCircuit).circuit).length === 0
      )
      .sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

/**
 * Saves a circuit under a name: one with the same name is replaced. Returns the new list, or
 * null when the browser refused (full or blocked) or the list is full.
 */
export function saveCircuit(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined,
  name: string,
  circuit: Circuit,
  program: string | undefined,
  now: number
): SavedCircuit[] | null {
  const clean = name.trim().slice(0, 60);
  if (!clean || !storage) return null;
  const list = loadCircuits(storage);
  const same = list.find((c) => c.name === clean);
  if (!same && list.length >= MAX_CIRCUITS) return null;
  const entry: SavedCircuit = {
    id: same?.id ?? `c${now.toString(36)}`,
    name: clean,
    updated: now,
    circuit: JSON.parse(JSON.stringify(circuit)) as Circuit,
    ...(program ? { program } : {})
  };
  const next = [entry, ...list.filter((c) => c.id !== entry.id)];
  try {
    storage.setItem(CIRCUITS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

/** Deletes a saved circuit; returns the new list (unchanged if the browser refused). */
export function deleteCircuit(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined,
  id: string
): SavedCircuit[] {
  const next = loadCircuits(storage).filter((c) => c.id !== id);
  try {
    storage?.setItem(CIRCUITS_KEY, JSON.stringify(next));
  } catch {
    return loadCircuits(storage);
  }
  return next;
}
