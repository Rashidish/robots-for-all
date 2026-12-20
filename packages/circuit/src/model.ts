// A circuit (electronics lab §5): the parts, where each pin sits (a breadboard hole or a point off
// the board), and the wires between points. Stored as JSON (.rfa-circuit.json) and checked here
// before use, like programs: unknown parts, extra fields, unsafe values or too many parts are
// refused.
import { isHole } from './breadboard';
import { type LedColour, LED_VOLTS, MAX_VOLTS, PARTS, type PartKind } from './parts';

export const CIRCUIT_FORMAT = 'robot-for-all-circuit';
export const CIRCUIT_VERSION = 1;
export const LIMITS = { parts: 40, wires: 120 } as const;

export interface PartProps {
  /** battery: 1.5, 3, 4.5 or 6 */
  volts?: number;
  /** resistor and potentiometer: ohms */
  ohms?: number;
  /** led */
  colour?: LedColour;
  /** switch: closed; button: pressed */
  on?: boolean;
  /** ldr: 0 dark to 1 bright; potentiometer: 0 (at a) to 1 (at b); distance: 0 far to 1 near */
  level?: number;
  /** microbit: the pins the program sets, 0 or 1; a pin it doesn't set is an input */
  outputs?: Partial<Record<'P0' | 'P1' | 'P2', 0 | 1>>;
}

export interface Part {
  id: string;
  kind: PartKind;
  /** Pin name → point (a breadboard hole like "e12", or a point off the board). */
  at: Record<string, string>;
  props?: PartProps;
}

export interface Wire {
  id: string;
  from: string;
  to: string;
}

export interface Circuit {
  parts: Part[];
  wires: Wire[];
}

const ID = /^[a-z][a-z0-9-]{0,23}$/;
/** A point off the board: "<part id>.<pin>", e.g. "bat1.+" or "mb.P0". */
const POINT = /^[a-z][a-z0-9-]{0,23}\.[A-Za-z0-9+-]{1,6}$/;
const RESISTOR_OHMS = [10, 47, 100, 220, 330, 470, 1_000, 2_200, 4_700, 10_000, 47_000, 100_000];

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every problem with an untrusted circuit (e.g. an opened file), as "path: message". */
export function circuitProblems(input: unknown): string[] {
  const out: string[] = [];
  const err = (path: string, message: string) => out.push(`${path}: ${message}`);
  if (!isObject(input)) return ['$: must be an object'];
  for (const k of Object.keys(input))
    if (k !== 'parts' && k !== 'wires') err(`$.${k}`, 'is not a circuit field');
  const parts = input['parts'];
  const wires = input['wires'];
  if (!Array.isArray(parts)) err('$.parts', 'must be a list');
  if (!Array.isArray(wires)) err('$.wires', 'must be a list');
  if (!Array.isArray(parts) || !Array.isArray(wires)) return out;
  if (parts.length > LIMITS.parts) err('$.parts', `at most ${String(LIMITS.parts)} parts`);
  if (wires.length > LIMITS.wires) err('$.wires', `at most ${String(LIMITS.wires)} wires`);
  const ids = new Set<string>();
  const point = (v: unknown, path: string) => {
    if (typeof v !== 'string' || !(isHole(v) || POINT.test(v))) err(path, 'is not a hole or point');
  };
  parts.forEach((p: unknown, i) => {
    const path = `$.parts[${String(i)}]`;
    if (!isObject(p)) return err(path, 'must be an object');
    for (const k of Object.keys(p))
      if (!['id', 'kind', 'at', 'props'].includes(k)) err(`${path}.${k}`, 'is not a part field');
    const id = p['id'];
    if (typeof id !== 'string' || !ID.test(id)) err(`${path}.id`, 'must be a short lower-case id');
    else if (ids.has(id)) err(`${path}.id`, 'is used twice');
    else ids.add(id);
    const kind = p['kind'];
    if (typeof kind !== 'string' || !(kind in PARTS))
      return err(`${path}.kind`, 'is not a lab part');
    const spec = PARTS[kind as PartKind];
    const at = p['at'];
    if (!isObject(at)) return err(`${path}.at`, 'must say where each pin is');
    for (const pin of spec.pins) point(at[pin], `${path}.at.${pin}`);
    for (const k of Object.keys(at))
      if (!spec.pins.includes(k)) err(`${path}.at.${k}`, `is not a pin of a ${kind}`);
    const props = p['props'] ?? {};
    if (!isObject(props)) return err(`${path}.props`, 'must be an object');
    const bad = (k: string, m: string) => err(`${path}.props.${k}`, m);
    for (const [k, v] of Object.entries(props)) {
      switch (k) {
        case 'volts':
          if (kind !== 'battery') bad(k, 'only a battery has volts');
          else if (typeof v !== 'number' || ![1.5, 3, 4.5, 6].includes(v) || v > MAX_VOLTS)
            bad(k, 'must be 1.5, 3, 4.5 or 6 (AA cells only)');
          break;
        case 'ohms':
          if (kind === 'resistor') {
            if (typeof v !== 'number' || !RESISTOR_OHMS.includes(v))
              bad(k, `must be one of ${RESISTOR_OHMS.join(', ')}`);
          } else if (kind === 'potentiometer') {
            if (v !== 1_000 && v !== 10_000 && v !== 100_000)
              bad(k, 'must be 1000, 10000 or 100000');
          } else bad(k, 'only resistors and potentiometers have ohms');
          break;
        case 'colour':
          if (kind !== 'led' || typeof v !== 'string' || !(v in LED_VOLTS))
            bad(k, 'an LED is red, yellow, green, blue or white');
          break;
        case 'on':
          if ((kind !== 'switch' && kind !== 'button') || typeof v !== 'boolean')
            bad(k, 'only a switch or button is on or off');
          break;
        case 'level':
          if (
            (kind !== 'ldr' && kind !== 'potentiometer' && kind !== 'distance') ||
            typeof v !== 'number' ||
            !(v >= 0 && v <= 1)
          )
            bad(k, 'must be from 0 to 1 (LDR, potentiometer or distance sensor)');
          break;
        case 'outputs':
          if (
            kind !== 'microbit' ||
            !isObject(v) ||
            Object.entries(v).some(
              ([pin, x]) => !['P0', 'P1', 'P2'].includes(pin) || (x !== 0 && x !== 1)
            )
          )
            bad(k, 'micro:bit outputs are P0, P1 or P2 set to 0 or 1');
          break;
        default:
          bad(k, 'is not a part setting');
      }
    }
  });
  wires.forEach((w: unknown, i) => {
    const path = `$.wires[${String(i)}]`;
    if (!isObject(w)) return err(path, 'must be an object');
    for (const k of Object.keys(w))
      if (!['id', 'from', 'to'].includes(k)) err(`${path}.${k}`, 'is not a wire field');
    if (typeof w['id'] !== 'string' || !ID.test(w['id'])) err(`${path}.id`, 'must be a short id');
    point(w['from'], `${path}.from`);
    point(w['to'], `${path}.to`);
  });
  return out;
}

/** A checked circuit from untrusted input, or an error naming the first problem. */
export function parseCircuit(input: unknown): Circuit {
  const problems = circuitProblems(input);
  if (problems.length) throw new Error(problems[0]);
  return input as Circuit;
}
