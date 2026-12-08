// A circuit as evidence (electronics lab EL-9, EL-d3): a lesson with a lab can ask for the
// learner's circuit. The hand-in screen offers the lesson's own lab circuit and My circuits;
// the chosen one goes to the files service as a small JSON file (like a program), and the
// teacher opens it in the lab. Only parts, holes and wires go: not the name the learner gave
// it on the phone, which could hold a name.
import { type Circuit, circuitProblems } from '../../../../packages/circuit/src/model';
import { loadCircuits } from './saved';

export const CIRCUIT_FILE_FORMAT = 'robot-for-all-circuit';

export interface CircuitChoice {
  /** 'lesson' for the lesson's lab circuit, else the saved circuit's id. */
  id: string;
  name: string;
  circuit: Circuit;
}

/** The lesson's own lab circuit (when it has parts), then My circuits. */
export function circuitChoices(
  storage: Pick<Storage, 'getItem'> | undefined,
  labKey: string | undefined,
  lessonName: string
): CircuitChoice[] {
  const out: CircuitChoice[] = [];
  if (labKey) {
    try {
      const c: unknown = JSON.parse(storage?.getItem(labKey) ?? 'null');
      if (circuitProblems(c).length === 0 && (c as Circuit).parts.length > 0)
        out.push({ id: 'lesson', name: lessonName, circuit: c as Circuit });
    } catch {
      // nothing kept for this lesson
    }
  }
  for (const c of loadCircuits(storage))
    if (c.circuit.parts.length) out.push({ id: c.id, name: c.name, circuit: c.circuit });
  return out;
}

/** The file handed in: the circuit only. */
export function circuitFile(choice: CircuitChoice): string {
  return JSON.stringify({ format: CIRCUIT_FILE_FORMAT, version: 1, circuit: choice.circuit });
}

/** A handed-in circuit file, checked; null if it isn't one. */
export function readCircuitFile(input: unknown): Circuit | null {
  if (typeof input !== 'object' || input === null) return null;
  const f = input as Record<string, unknown>;
  if (f['format'] !== CIRCUIT_FILE_FORMAT || f['version'] !== 1) return null;
  if (circuitProblems(f['circuit']).length) return null;
  return f['circuit'] as Circuit;
}

/** The lab link that opens a circuit (base64url of its file), like the code editor's #open=. */
export function labOpenLink(file: string): string {
  const bytes = new TextEncoder().encode(file);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `/electronics/lab/#open=${b64}`;
}

/** The circuit in a lab link's #open=, or null. */
export function fromLabHash(hash: string): Circuit | null {
  const m = /^#open=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m?.[1] || m[1].length > 400_000) return null;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return readCircuitFile(JSON.parse(text));
  } catch {
    return null;
  }
}
