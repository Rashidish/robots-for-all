// The lab's DC solver (electronics lab EL-4): nodal analysis of a small, battery-only circuit.
// Every source is a voltage behind a small resistance, turned into a current source with a
// conductance (its Norton equivalent), so the system is just G·V = I. Wires join points into one
// node. LEDs are piecewise-linear diodes (off, or their forward voltage plus a small resistance)
// and the motor driver's outputs follow its inputs, so the solve repeats until no LED or driver
// changes state. Every node also has a tiny leak to a reference, so a part that isn't connected
// to anything still has an answer.
import { netOf } from './breadboard';
import type { Circuit, Part } from './model';
import {
  BUZZER,
  CELL_OHMS,
  CELL_VOLTS,
  DISTANCE,
  DRIVER,
  LDR,
  LED_FULL_AMPS,
  LED_MAX_AMPS,
  LED_ON_OHMS,
  LED_VOLTS,
  MAX_VOLTS,
  MICROBIT,
  MOTOR,
  SHORT_AMPS
} from './parts';

/** What the lab shows for a part (EL-5). Currents in amps, from the part's first pin to its second. */
export interface PartState {
  id: string;
  volts: number;
  amps: number;
  /** led: 0–1; motor: speed 0–1, negative when it turns the other way; buzzer: 0 or 1 */
  level: number;
}

/** A safe failure or a hint, as an i18n key with the part it is about (EL-5). */
export interface Problem {
  key:
    | 'circuit_led_burnt'
    | 'circuit_led_backwards'
    | 'circuit_battery_short'
    | 'circuit_motor_weak'
    | 'circuit_pin_overload';
  part: string;
}

export interface Solution {
  /** Each point's volts (holes, rails and off-board points that are in use). */
  volts: Record<string, number>;
  parts: Record<string, PartState>;
  problems: Problem[];
  /** A micro:bit pin read by the program (an input): 1 when high. */
  reads: Record<string, 0 | 1>;
}

const OFF_OHMS = 1e9;
const GMIN = 1e-9;
const SWITCH_OHMS = 0.05;

/** Joins points into nodes: wires and the breadboard's own strips. */
function nodesOf(circuit: Circuit) {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.has(r) && parent.get(r) !== r) r = parent.get(r) ?? r;
    parent.set(x, r);
    return r;
  };
  const join = (a: string, b: string) => {
    const ra = find(netOf(a));
    const rb = find(netOf(b));
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const w of circuit.wires) join(w.from, w.to);
  const index = new Map<string, number>();
  const node = (point: string) => {
    const root = find(netOf(point));
    let i = index.get(root);
    if (i === undefined) {
      i = index.size;
      index.set(root, i);
    }
    return i;
  };
  for (const p of circuit.parts) for (const point of Object.values(p.at)) node(point);
  for (const w of circuit.wires) {
    node(w.from);
    node(w.to);
  }
  return { node, size: () => index.size };
}

/**
 * Which points are joined (by wires and the breadboard's strips): a function giving each point's
 * node number, the same number for joined points. The circuit diagram (EL-3) draws one line per node.
 */
export function connections(circuit: Circuit): (point: string) => number {
  return nodesOf(circuit).node;
}

/** A value from an array, 0 if missing. */
const at = (a: ArrayLike<number>, k: number) => a[k] ?? 0;

/** Solves A·x = b in place (A is n×n, row by row; Gaussian elimination with partial pivoting). */
function linearSolve(a: Float64Array, b: Float64Array, n: number): Float64Array {
  const swap = (arr: Float64Array, x: number, y: number) => {
    const t = at(arr, x);
    arr[x] = at(arr, y);
    arr[y] = t;
  };
  for (let c = 0; c < n; c += 1) {
    let pivot = c;
    for (let r = c + 1; r < n; r += 1)
      if (Math.abs(at(a, r * n + c)) > Math.abs(at(a, pivot * n + c))) pivot = r;
    if (pivot !== c) {
      for (let k = 0; k < n; k += 1) swap(a, c * n + k, pivot * n + k);
      swap(b, c, pivot);
    }
    const d = at(a, c * n + c);
    if (Math.abs(d) < 1e-30) continue;
    for (let r = c + 1; r < n; r += 1) {
      const f = at(a, r * n + c) / d;
      if (f === 0) continue;
      for (let k = c; k < n; k += 1) a[r * n + k] = at(a, r * n + k) - f * at(a, c * n + k);
      b[r] = at(b, r) - f * at(b, c);
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r -= 1) {
    let s = at(b, r);
    for (let k = r + 1; k < n; k += 1) s -= at(a, r * n + k) * at(x, k);
    const d = at(a, r * n + r);
    x[r] = Math.abs(d) < 1e-30 ? 0 : s / d;
  }
  return x;
}

const batteryVolts = (p: Part) => Math.min(p.props?.volts ?? 3, MAX_VOLTS);
const ldrOhms = (level: number) =>
  10 **
  (Math.log10(LDR.darkOhms) - level * (Math.log10(LDR.darkOhms) - Math.log10(LDR.brightOhms)));

/** OUT as a share of the supply, for how near the hand is (0 far, 1 right up close). */
export const distanceShare = (level: number) =>
  DISTANCE.farShare + Math.min(Math.max(level, 0), 1) * (DISTANCE.nearShare - DISTANCE.farShare);

/** Solves the circuit: every point's volts, each part's state, and any problems. */
export function solve(circuit: Circuit): Solution {
  const { node, size } = nodesOf(circuit);
  const n = size();
  const pin = (p: Part, name: string) => node(p.at[name] ?? `${p.id}.${name}`);

  // State the iteration settles: which LEDs conduct, and what each driver's outputs do.
  const ledOn = new Map<string, boolean>();
  const drive = new Map<string, -1 | 0 | 1 | 2>(); // 0 off, 1 forward, -1 backward, 2 brake
  const sensorOn = new Map<string, boolean>(); // distance sensors with enough supply
  let v: Float64Array = new Float64Array(n);

  for (let round = 0; round < 40; round += 1) {
    const g = new Float64Array(n * n);
    const i = new Float64Array(n);
    const addG = (a: number, b: number, x: number) => {
      g[a * n + b] = at(g, a * n + b) + x;
    };
    const addI = (a: number, x: number) => {
      i[a] = at(i, a) + x;
    };
    for (let k = 0; k < n; k += 1) addG(k, k, GMIN);
    /** A resistance between two nodes. */
    const r = (a: number, b: number, ohms: number) => {
      const c = 1 / ohms;
      addG(a, a, c);
      addG(b, b, c);
      addG(a, b, -c);
      addG(b, a, -c);
    };
    /** A source: `volts` from b up to a, behind `ohms`. */
    const source = (a: number, b: number, volts: number, ohms: number) => {
      r(a, b, ohms);
      addI(a, volts / ohms);
      addI(b, -volts / ohms);
    };
    for (const p of circuit.parts) {
      switch (p.kind) {
        case 'battery': {
          const volts = batteryVolts(p);
          source(pin(p, '+'), pin(p, '-'), volts, (volts / CELL_VOLTS) * CELL_OHMS);
          break;
        }
        case 'resistor':
          r(pin(p, 'a'), pin(p, 'b'), p.props?.ohms ?? 220);
          break;
        case 'switch':
        case 'button':
          r(pin(p, 'a'), pin(p, 'b'), p.props?.on ? SWITCH_OHMS : OFF_OHMS);
          break;
        case 'buzzer':
          r(pin(p, '+'), pin(p, '-'), BUZZER.ohms);
          break;
        case 'motor':
          r(pin(p, 'a'), pin(p, 'b'), MOTOR.ohms);
          break;
        case 'ldr':
          r(pin(p, 'a'), pin(p, 'b'), ldrOhms(p.props?.level ?? 0.5));
          break;
        case 'potentiometer': {
          const total = p.props?.ohms ?? 10_000;
          const level = p.props?.level ?? 0.5;
          r(pin(p, 'a'), pin(p, 'w'), Math.max(level * total, 1));
          r(pin(p, 'w'), pin(p, 'b'), Math.max((1 - level) * total, 1));
          break;
        }
        case 'distance': {
          // Powered, OUT is a share of the supply behind the module's output resistance; unpowered,
          // OUT sinks to its GND through the module (1 MΩ). The supply it sees comes from the last
          // round, like the LEDs.
          const gnd = pin(p, 'GND');
          r(pin(p, 'VCC'), gnd, DISTANCE.ohms);
          const supply = at(v, pin(p, 'VCC')) - at(v, gnd);
          if (sensorOn.get(p.id))
            source(
              pin(p, 'OUT'),
              gnd,
              supply * distanceShare(p.props?.level ?? 0),
              DISTANCE.outOhms
            );
          else r(pin(p, 'OUT'), gnd, 1e6);
          break;
        }
        case 'led': {
          const vf = LED_VOLTS[p.props?.colour ?? 'red'];
          if (ledOn.get(p.id)) source(pin(p, 'anode'), pin(p, 'cathode'), vf, LED_ON_OHMS);
          else r(pin(p, 'anode'), pin(p, 'cathode'), OFF_OHMS);
          break;
        }
        case 'microbit': {
          const gnd = pin(p, 'GND');
          source(pin(p, '3V'), gnd, MICROBIT.volts, MICROBIT.supplyOhms);
          for (const name of ['P0', 'P1', 'P2'] as const) {
            const out = p.props?.outputs?.[name];
            if (out === undefined) r(pin(p, name), gnd, OFF_OHMS);
            else source(pin(p, name), gnd, out ? MICROBIT.volts : 0, MICROBIT.pinOhms);
          }
          break;
        }
        case 'motor-driver': {
          const gnd = pin(p, 'GND');
          const vm = pin(p, 'VM');
          const o1 = pin(p, 'OUT1');
          const o2 = pin(p, 'OUT2');
          r(pin(p, 'IN1'), gnd, OFF_OHMS);
          r(pin(p, 'IN2'), gnd, OFF_OHMS);
          const mode = drive.get(p.id) ?? 0;
          // Each output is joined to VM (high) or GND (low) through the driver's small resistance.
          if (mode === 1 || mode === -1) {
            r(mode === 1 ? o1 : o2, vm, DRIVER.outOhms);
            r(mode === 1 ? o2 : o1, gnd, DRIVER.outOhms);
          } else if (mode === 2) {
            r(o1, gnd, DRIVER.outOhms);
            r(o2, gnd, DRIVER.outOhms);
          }
          break;
        }
      }
    }
    v = linearSolve(g, i, n);

    // Settle the LEDs and drivers; stop when nothing changes.
    let changed = false;
    for (const p of circuit.parts) {
      if (p.kind === 'led') {
        const vf = LED_VOLTS[p.props?.colour ?? 'red'];
        const across = at(v, pin(p, 'anode')) - at(v, pin(p, 'cathode'));
        const was = ledOn.get(p.id) ?? false;
        // On: it stays on while at least a microamp flows forward (less is leakage through an open
        // switch); off: it turns on above its forward voltage.
        const now = was ? (across - vf) / LED_ON_OHMS > 1e-6 : across > vf;
        if (now !== was) {
          ledOn.set(p.id, now);
          changed = true;
        }
      } else if (p.kind === 'distance') {
        const now = at(v, pin(p, 'VCC')) - at(v, pin(p, 'GND')) >= DISTANCE.minVolts;
        if (now !== (sensorOn.get(p.id) ?? false)) {
          sensorOn.set(p.id, now);
          changed = true;
        }
      } else if (p.kind === 'motor-driver') {
        const gnd = at(v, pin(p, 'GND'));
        const in1 = at(v, pin(p, 'IN1')) - gnd > DRIVER.highVolts;
        const in2 = at(v, pin(p, 'IN2')) - gnd > DRIVER.highVolts;
        const mode = in1 && in2 ? 2 : in1 ? 1 : in2 ? -1 : 0;
        if (mode !== (drive.get(p.id) ?? 0)) {
          drive.set(p.id, mode);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  // Read out each part.
  const volts: Record<string, number> = {};
  for (const p of circuit.parts)
    for (const point of Object.values(p.at)) volts[point] = at(v, node(point));
  for (const w of circuit.wires) {
    volts[w.from] = at(v, node(w.from));
    volts[w.to] = at(v, node(w.to));
  }
  const parts: Record<string, PartState> = {};
  const problems: Problem[] = [];
  const reads: Record<string, 0 | 1> = {};
  const across = (p: Part, a: string, b: string) => at(v, pin(p, a)) - at(v, pin(p, b));
  for (const p of circuit.parts) {
    let state: PartState = { id: p.id, volts: 0, amps: 0, level: 0 };
    switch (p.kind) {
      case 'battery': {
        const volts = batteryVolts(p);
        const vb = across(p, '+', '-');
        const amps = (volts - vb) / ((volts / CELL_VOLTS) * CELL_OHMS);
        state = { id: p.id, volts: vb, amps, level: 0 };
        if (amps > SHORT_AMPS) problems.push({ key: 'circuit_battery_short', part: p.id });
        break;
      }
      case 'resistor':
      case 'switch':
      case 'button':
      case 'ldr': {
        const d = across(p, 'a', 'b');
        const ohms =
          p.kind === 'resistor'
            ? (p.props?.ohms ?? 220)
            : p.kind === 'ldr'
              ? ldrOhms(p.props?.level ?? 0.5)
              : p.props?.on
                ? SWITCH_OHMS
                : OFF_OHMS;
        state = { id: p.id, volts: d, amps: d / ohms, level: 0 };
        break;
      }
      case 'potentiometer': {
        const d = across(p, 'a', 'b');
        state = { id: p.id, volts: d, amps: 0, level: p.props?.level ?? 0.5 };
        break;
      }
      case 'distance': {
        // volts: OUT from its GND; level: 1 while it has enough supply to work.
        state = {
          id: p.id,
          volts: across(p, 'OUT', 'GND'),
          amps: across(p, 'VCC', 'GND') / DISTANCE.ohms,
          level: sensorOn.get(p.id) ? 1 : 0
        };
        break;
      }
      case 'led': {
        const vf = LED_VOLTS[p.props?.colour ?? 'red'];
        const d = across(p, 'anode', 'cathode');
        const amps = ledOn.get(p.id) ? Math.max((d - vf) / LED_ON_OHMS, 0) : 0;
        state = { id: p.id, volts: d, amps, level: Math.min(amps / LED_FULL_AMPS, 1) };
        if (amps > LED_MAX_AMPS) problems.push({ key: 'circuit_led_burnt', part: p.id });
        // Connected the wrong way round: enough volts to light it, but backwards.
        if (-d > vf) problems.push({ key: 'circuit_led_backwards', part: p.id });
        break;
      }
      case 'buzzer': {
        const d = across(p, '+', '-');
        state = { id: p.id, volts: d, amps: d / BUZZER.ohms, level: d >= BUZZER.minVolts ? 1 : 0 };
        break;
      }
      case 'motor': {
        const d = across(p, 'a', 'b');
        const speed =
          Math.abs(d) < MOTOR.startVolts
            ? 0
            : Math.sign(d) * Math.min(Math.abs(d) / MOTOR.fullVolts, 1);
        state = { id: p.id, volts: d, amps: d / MOTOR.ohms, level: speed };
        if (Math.abs(d) > 0.1 && speed === 0)
          problems.push({ key: 'circuit_motor_weak', part: p.id });
        break;
      }
      case 'microbit': {
        const gnd = at(v, pin(p, 'GND'));
        state = { id: p.id, volts: at(v, pin(p, '3V')) - gnd, amps: 0, level: 0 };
        for (const name of ['P0', 'P1', 'P2'] as const) {
          const out = p.props?.outputs?.[name];
          const vp = at(v, pin(p, name)) - gnd;
          if (out === undefined) {
            reads[`${p.id}.${name}`] = vp > MICROBIT.highVolts ? 1 : 0;
          } else {
            const amps = ((out ? MICROBIT.volts : 0) - vp) / MICROBIT.pinOhms;
            if (Math.abs(amps) > MICROBIT.pinMaxAmps) {
              problems.push({ key: 'circuit_pin_overload', part: p.id });
            }
          }
        }
        break;
      }
      case 'motor-driver':
        state = {
          id: p.id,
          volts: across(p, 'OUT1', 'OUT2'),
          amps: 0,
          level: drive.get(p.id) ?? 0
        };
        break;
    }
    parts[p.id] = state;
  }
  return { volts, parts, problems, reads };
}
