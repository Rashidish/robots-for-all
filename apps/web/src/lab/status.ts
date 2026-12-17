// The lab's status bar (electronics lab EL-23, EL-26): the first thing wrong with the circuit in
// plain words, with what Fix would do, and the total current from the battery packs. Problems
// come from the engine (EL-8); the lab adds its own that a real build gets wrong: a part with
// both legs on one point, a battery's + on a ground, the battery's + joined to the micro:bit's
// 3V, grounds not joined, and a motor powered by the micro:bit instead of a battery pack (EL-26).
import type { Circuit, Part } from '../../../../packages/circuit/src/model';
import { connections, type Solution } from '../../../../packages/circuit/src/solve';
import { mistakes, pointOf, type Mistake } from './breakout';

export type Warning =
  Mistake | 'lab_warn_rails_joined' | 'lab_warn_grounds' | 'lab_warn_motor_power';

/** What Fix does: turn a part round, join the grounds, undo the last change, or show the part. */
export type Fix = 'turn' | 'grounds' | 'undo' | 'show';

export interface Status {
  /** The first problem's translation key and the part it is about; null when all is well. */
  first: { key: string; part: string | null; fix: Fix | null } | null;
  /** How many problems and warnings there are in all. */
  count: number;
  /** Amps drawn from battery packs; null when there is no battery pack. */
  amps: number | null;
}

/** The lab's own warnings (EL-23, EL-26), worked out from which points share a node. */
export function warnings(circuit: Circuit): Array<{ key: Warning; part: string }> {
  const node = connections(circuit);
  const mb = circuit.parts.find((p) => p.kind === 'microbit');
  const packs = circuit.parts.filter((p) => p.kind === 'battery');
  // A part left out or a battery's + on a ground first: joining the grounds wouldn't help.
  const out: Array<{ key: Warning; part: string }> = mistakes(circuit);
  const plusOnGround = new Set(
    out.filter((m) => m.key === 'lab_warn_plus_ground').map((m) => m.part)
  );
  const at = (p: Part, pin: string) => node(pointOf(p, pin));
  // Everything a node touches, to tell whether a pack is in use at all.
  const touches = (n: number, self: Part) =>
    circuit.parts.some(
      (q) => q !== self && Object.keys(q.at).some((pin) => node(pointOf(q, pin)) === n)
    ) || circuit.wires.some((w) => node(w.from) === n || node(w.to) === n);
  if (mb)
    for (const pack of packs) {
      if (at(pack, '+') === at(mb, '3V')) out.push({ key: 'lab_warn_rails_joined', part: pack.id });
      else if (
        !plusOnGround.has(pack.id) &&
        touches(at(pack, '+'), pack) &&
        at(pack, '-') !== at(mb, 'GND')
      )
        out.push({ key: 'lab_warn_grounds', part: pack.id });
    }
  if (mb) {
    const fromBoard = new Set(['3V', 'P0', 'P1', 'P2'].map((pin) => at(mb, pin)));
    for (const p of circuit.parts) {
      const pins = p.kind === 'motor' ? ['a', 'b'] : p.kind === 'motor-driver' ? ['VM'] : [];
      if (pins.some((pin) => fromBoard.has(at(p, pin))))
        out.push({ key: 'lab_warn_motor_power', part: p.id });
    }
  }
  return out;
}

const FIX: Record<string, Fix> = {
  circuit_led_backwards: 'turn',
  lab_warn_reversed: 'turn',
  lab_warn_grounds: 'grounds'
};

/** The status bar for a solved circuit; `canUndo` when there is a change to undo. */
export function statusOf(circuit: Circuit, result: Solution, canUndo: boolean): Status {
  // A reversed part the engine already sees (current flowing backwards) is shown once.
  const backwards = new Set(
    result.problems.filter((q) => q.key === 'circuit_led_backwards').map((q) => q.part)
  );
  const all: Array<{ key: string; part: string }> = [
    ...result.problems,
    ...warnings(circuit).filter((w) => !(w.key === 'lab_warn_reversed' && backwards.has(w.part)))
  ];
  const packs = circuit.parts.filter((p) => p.kind === 'battery');
  const amps = packs.length
    ? packs.reduce((sum, p) => sum + Math.max(result.parts[p.id]?.amps ?? 0, 0), 0)
    : null;
  const top = all[0];
  if (!top) return { first: null, count: 0, amps };
  const fix = FIX[top.key] ?? (canUndo ? 'undo' : 'show');
  return { first: { key: top.key, part: top.part, fix }, count: all.length, amps };
}

/** Milliamps for the status bar, rounded the way a meter shows them. */
export const milliamps = (amps: number): string => {
  const ma = amps * 1000;
  return ma < 10 ? ma.toFixed(1) : String(Math.round(ma));
};
