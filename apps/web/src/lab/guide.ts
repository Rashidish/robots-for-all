// Guided build (electronics lab EL-24): a starting circuit can list its steps, each naming the
// parts and wires of the circuit that go in at that step. "Build it step by step" takes those
// out; the next step's places show as faint outlines on the breadboard, and a step opens only
// when the one before it is built where the outline shows.
import type { Circuit, Part, Wire } from '../../../../packages/circuit/src/model';

/** A guide: the steps in order, each the ids of 1 to 4 of the circuit's parts or wires. */
export type Guide = string[][];

export const GUIDE_LIMITS = { steps: 12, perStep: 4 } as const;

/** Parts whose two legs can go either way round. */
const EITHER_WAY = new Set(['resistor', 'button', 'switch']);

/** Every problem in a circuit file's `guide`, as "<path>: <message>". */
export function guideProblems(guide: unknown, circuit: Circuit, path = '$.guide'): string[] {
  if (!Array.isArray(guide)) return [`${path}: must be a list of steps`];
  const out: string[] = [];
  if (guide.length < 1 || guide.length > GUIDE_LIMITS.steps)
    out.push(`${path}: has 1 to ${String(GUIDE_LIMITS.steps)} steps`);
  const ids = new Set([...circuit.parts.map((p) => p.id), ...circuit.wires.map((w) => w.id)]);
  const seen = new Set<string>();
  guide.forEach((step: unknown, i) => {
    const at = `${path}[${String(i)}]`;
    if (!Array.isArray(step) || step.length < 1 || step.length > GUIDE_LIMITS.perStep) {
      out.push(`${at}: names 1 to ${String(GUIDE_LIMITS.perStep)} parts or wires`);
      return;
    }
    for (const id of step as unknown[]) {
      if (typeof id !== 'string' || !ids.has(id))
        out.push(`${at}: "${String(id)}" is not in the circuit`);
      else if (seen.has(id)) out.push(`${at}: "${id}" is in an earlier step`);
      else seen.add(id);
    }
  });
  return out;
}

/** The circuit with every part and wire the guide adds taken out: where the guide starts. */
export function guidedStart(circuit: Circuit, guide: Guide): Circuit {
  const guided = new Set(guide.flat());
  const keep = <T extends { id: string }>(x: T) => !guided.has(x.id);
  return {
    parts: circuit.parts.filter(keep).map((p) => structuredClone(p)),
    wires: circuit.wires.filter(keep).map((w) => ({ ...w }))
  };
}

function samePart(a: Part, b: Part): boolean {
  if (a.kind !== b.kind) return false;
  if ((a.props?.ohms ?? null) !== (b.props?.ohms ?? null)) return false;
  if (a.kind === 'battery' && (a.props?.volts ?? null) !== (b.props?.volts ?? null)) return false;
  const pins = Object.keys(b.at);
  if (pins.every((pin) => a.at[pin] === b.at[pin])) return true;
  // A resistor, button or switch can go in either way round.
  const [p, q] = pins;
  return (
    EITHER_WAY.has(a.kind) &&
    pins.length === 2 &&
    p !== undefined &&
    q !== undefined &&
    a.at[p] === b.at[q] &&
    a.at[q] === b.at[p]
  );
}

const sameWire = (a: Wire, b: Wire) =>
  (a.from === b.from && a.to === b.to) || (a.from === b.to && a.to === b.from);

/** Whether the learner's circuit has the target's part or wire `id`, where the target has it. */
export function itemBuilt(learner: Circuit, target: Circuit, id: string): boolean {
  const part = target.parts.find((p) => p.id === id);
  if (part) return learner.parts.some((p) => samePart(p, part));
  const wire = target.wires.find((w) => w.id === id);
  return wire ? learner.wires.some((w) => sameWire(w, wire)) : false;
}

/** The first step not built yet (0-based), or the number of steps when all are built. */
export function guideStep(learner: Circuit, target: Circuit, guide: Guide): number {
  const i = guide.findIndex((step) => !step.every((id) => itemBuilt(learner, target, id)));
  return i === -1 ? guide.length : i;
}

/** The points a step's part or wire goes in: its legs, or the wire's two ends. */
export function itemPoints(target: Circuit, id: string): string[] {
  const part = target.parts.find((p) => p.id === id);
  if (part) return Object.values(part.at);
  const wire = target.wires.find((w) => w.id === id);
  return wire ? [wire.from, wire.to] : [];
}
