// The micro:bit in the lab (electronics lab EL-7): the learner's program from the code editor
// runs in the on-screen micro:bit, and the pins it sets drive the circuit on the breadboard.
// The program comes from "My programs" on this phone (the editor's store); nothing is uploaded.
import type { Circuit } from '../../../../packages/circuit/src/model';
import type { Solution } from '../../../../packages/circuit/src/solve';
import { filesFor, toPython } from '../../../../packages/blocks/src/python';
import { fromBlockly } from '../../../../packages/blocks/src/blockly/serialization';
import { parseProgram } from '../../../../packages/blocks/src/program';
import { modulesFor } from '../code/robot';
import { loadStore, type SavedProgram, saveStore, STORAGE_KEY } from '../code/storage';

export type Pin = 'P0' | 'P1' | 'P2';
export type Outputs = Partial<Record<Pin, 0 | 1>>;

/** The programs saved in the code editor on this phone, newest first. */
export function labPrograms(
  storage: Pick<Storage, 'getItem'> | undefined
): Array<{ id: string; name: string; program: SavedProgram }> {
  const store = loadStore(storage);
  return Object.values(store.programs)
    .filter((p) => typeof p.id === 'string' && typeof p.name === 'string')
    .sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0))
    .map((p) => ({ id: p.id, name: p.name, program: p }));
}

/** Where the code editor keeps its programs: the lab rereads them when this key changes. */
export const PROGRAMS_KEY = STORAGE_KEY;

/**
 * Makes a saved program the one the code editor opens (the code panel, EL-27), so the panel
 * shows the program chosen in the lab. False if there is no such program or storage refused.
 */
export function openInEditor(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined,
  id: string
): boolean {
  const store = loadStore(storage);
  if (!store.programs[id]) return false;
  return saveStore(storage, { ...store, current: id });
}

/** The program the code editor has open, which the code panel's Start runs. */
export function editorProgram(storage: Pick<Storage, 'getItem'> | undefined): string | null {
  const store = loadStore(storage);
  return store.current && store.programs[store.current] ? store.current : null;
}

/** A saved program as MicroPython, or null if its blocks can't be read. */
export function programCode(program: SavedProgram): string | null {
  if (typeof program.python === 'string') return program.python;
  try {
    return toPython(parseProgram(fromBlockly(program.workspace as Record<string, unknown>)));
  } catch {
    return null;
  }
}

/** The MicroPython files for a saved program, or null if its blocks can't be read. */
export function programFiles(program: SavedProgram): Record<string, string> | null {
  const code = programCode(program);
  return code === null ? null : filesFor(code, modulesFor('screen'));
}

/**
 * A pin the program set, as the circuit sees it: on (3 V) or off (0 V). An analog output
 * (write_analog) counts as on from half way up, because the lab works in steady volts and has
 * no pulses (a dimmed LED shows as on).
 */
export function pinLevel(value: number, analog: boolean): 0 | 1 {
  return (analog ? value >= 512 : value !== 0) ? 1 : 0;
}

/** The pin numbers the simulator reports, as the circuit's pin names. */
export function pinName(pin: number): Pin | null {
  return pin === 0 ? 'P0' : pin === 1 ? 'P1' : pin === 2 ? 'P2' : null;
}

/** The circuit with every micro:bit's pins set as the running program set them. */
export function withOutputs(circuit: Circuit, outputs: Outputs): Circuit {
  if (!circuit.parts.some((p) => p.kind === 'microbit')) return circuit;
  return {
    ...circuit,
    parts: circuit.parts.map((p) =>
      p.kind === 'microbit' ? { ...p, props: { ...p.props, outputs: { ...outputs } } } : p
    )
  };
}

/** What the circuit puts on a pin the program doesn't set: high or low, and 0–1023 for 0–3 V. */
export interface PinInput {
  pin: 0 | 1 | 2;
  digital: 0 | 1;
  analog: number;
}

/**
 * The micro:bit's input pins as its program reads them (EL-c3b): read_digital is high above
 * 1.5 V, read_analog gives 0 to 1023 for 0 to 3 V from its GND. The first micro:bit only (the
 * lab runs one program). A pin the program set is an output and isn't read here.
 */
export function pinInputs(circuit: Circuit, solution: Solution, outputs: Outputs): PinInput[] {
  const mb = circuit.parts.find((p) => p.kind === 'microbit');
  if (!mb) return [];
  const gnd = solution.volts[mb.at['GND'] ?? ''] ?? 0;
  const out: PinInput[] = [];
  (['P0', 'P1', 'P2'] as const).forEach((name, pin) => {
    if (outputs[name] !== undefined) return;
    const volts = (solution.volts[mb.at[name] ?? ''] ?? gnd) - gnd;
    out.push({
      pin: pin as 0 | 1 | 2,
      digital: solution.reads[`${mb.id}.${name}`] ?? 0,
      analog: Math.max(0, Math.min(1023, Math.round((volts / 3) * 1023)))
    });
  });
  return out;
}
