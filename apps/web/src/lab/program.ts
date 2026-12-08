// The micro:bit in the lab (electronics lab EL-7): the learner's program from the code editor
// runs in the on-screen micro:bit, and the pins it sets drive the circuit on the breadboard.
// The program comes from "My programs" on this phone (the editor's store); nothing is uploaded.
import type { Circuit } from '../../../../packages/circuit/src/model';
import { filesFor, toPython } from '../../../../packages/blocks/src/python';
import { fromBlockly } from '../../../../packages/blocks/src/blockly/serialization';
import { parseProgram } from '../../../../packages/blocks/src/program';
import { modulesFor } from '../code/robot';
import { loadStore, type SavedProgram } from '../code/storage';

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

/** The MicroPython files for a saved program, or null if its blocks can't be read. */
export function programFiles(program: SavedProgram): Record<string, string> | null {
  let code: string;
  if (typeof program.python === 'string') code = program.python;
  else {
    try {
      code = toPython(parseProgram(fromBlockly(program.workspace as Record<string, unknown>)));
    } catch {
      return null;
    }
  }
  return filesFor(code, modulesFor('screen'));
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
