// Lab challenges (electronics lab EL-10, EL-d2): a starting circuit can set a goal, a short list
// of checks the solver answers ("an LED is lit", "two LEDs are lit", "no more than 20 mA through
// the LED", "the buzzer sounds only while the button is pressed or the switch is on", "the LED
// lights only in the light"). Checks name a kind of part, not a part id,
// because learners build their own circuit; the words come from i18n keys.
import type { Circuit } from '../../../../packages/circuit/src/model';
import { solve, type Solution } from '../../../../packages/circuit/src/solve';

/** Parts that do something you can see or hear. */
export const ACTIVE_KINDS = ['led', 'buzzer', 'motor'] as const;
export type ActiveKind = (typeof ACTIVE_KINDS)[number];
/** Parts whose current a goal can limit. */
export const CURRENT_KINDS = ['led', 'buzzer', 'motor', 'resistor'] as const;
export type CurrentKind = (typeof CURRENT_KINDS)[number];

export type GoalCheck =
  | { check: 'on'; part: ActiveKind; count?: number }
  | { check: 'max_ma'; part: CurrentKind; ma: number }
  | { check: 'safe' }
  | { check: 'only_when_pressed'; part: ActiveKind }
  | { check: 'only_when_light'; part: ActiveKind };

export const MAX_CHECKS = 5;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every problem in a goal, as "<path>: <message>" (path from `$`). */
export function goalProblems(input: unknown, path = '$'): string[] {
  if (!Array.isArray(input)) return [`${path}: must be a list of checks`];
  const out: string[] = [];
  if (input.length < 1 || input.length > MAX_CHECKS)
    out.push(`${path}: 1 to ${String(MAX_CHECKS)} checks`);
  input.forEach((c: unknown, i) => {
    const at = `${path}[${String(i)}]`;
    if (!isObject(c)) {
      out.push(`${at}: must be an object`);
      return;
    }
    const allowed: Record<string, string[]> = {
      on: ['check', 'part', 'count'],
      max_ma: ['check', 'part', 'ma'],
      safe: ['check'],
      only_when_pressed: ['check', 'part'],
      only_when_light: ['check', 'part']
    };
    const fields = allowed[String(c['check'])];
    if (!fields) {
      out.push(`${at}.check: must be on, max_ma, safe, only_when_pressed or only_when_light`);
      return;
    }
    for (const k of Object.keys(c)) if (!fields.includes(k)) out.push(`${at}.${k}: is not a field`);
    if (
      c['check'] === 'on' ||
      c['check'] === 'only_when_pressed' ||
      c['check'] === 'only_when_light'
    ) {
      if (!(ACTIVE_KINDS as readonly string[]).includes(String(c['part'])))
        out.push(`${at}.part: must be led, buzzer or motor`);
    }
    if ('count' in c) {
      const n = c['count'];
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 5)
        out.push(`${at}.count: must be a whole number from 1 to 5`);
    }
    if (c['check'] === 'max_ma') {
      if (!(CURRENT_KINDS as readonly string[]).includes(String(c['part'])))
        out.push(`${at}.part: must be led, buzzer, motor or resistor`);
      const ma = c['ma'];
      if (typeof ma !== 'number' || !(ma > 0 && ma <= 500))
        out.push(`${at}.ma: must be a number of milliamps from 1 to 500`);
    }
  });
  return out;
}

const PROBLEM_PARTS = (s: Solution) => new Set(s.problems.map((p) => p.part));

/** How many parts of this kind are doing something (lit, sounding, turning) and not broken. */
function countOn(circuit: Circuit, s: Solution, kind: ActiveKind): number {
  const broken = PROBLEM_PARTS(s);
  return circuit.parts.filter(
    (p) => p.kind === kind && !broken.has(p.id) && Math.abs(s.parts[p.id]?.level ?? 0) > 0.05
  ).length;
}
const anyOn = (circuit: Circuit, s: Solution, kind: ActiveKind) => countOn(circuit, s, kind) > 0;

/** Every button pressed and switch on, or every one released and off. */
const withButtons = (circuit: Circuit, on: boolean): Circuit => ({
  ...circuit,
  parts: circuit.parts.map((p) =>
    p.kind === 'button' || p.kind === 'switch' ? { ...p, props: { ...p.props, on } } : p
  )
});

/** Every light sensor in bright light, or in the dark. */
const withLight = (circuit: Circuit, level: number): Circuit => ({
  ...circuit,
  parts: circuit.parts.map((p) => (p.kind === 'ldr' ? { ...p, props: { ...p.props, level } } : p))
});

/** On in one state and off in the other: the part really is controlled. */
const controlled = (kind: ActiveKind, on: Circuit, off: Circuit): boolean =>
  anyOn(on, solve(on), kind) && !anyOn(off, solve(off), kind);

/** Whether each check is met by the circuit, in order. */
export function goalMet(circuit: Circuit, goal: GoalCheck[], solution = solve(circuit)): boolean[] {
  return goal.map((g) => {
    switch (g.check) {
      case 'on':
        return countOn(circuit, solution, g.part) >= (g.count ?? 1);
      case 'safe':
        return circuit.parts.length > 0 && solution.problems.length === 0;
      case 'max_ma': {
        const parts = circuit.parts.filter((p) => p.kind === g.part);
        return (
          parts.length > 0 &&
          parts.every((p) => Math.abs(solution.parts[p.id]?.amps ?? 0) * 1000 <= g.ma)
        );
      }
      case 'only_when_pressed':
        return (
          circuit.parts.some((p) => p.kind === 'button' || p.kind === 'switch') &&
          controlled(g.part, withButtons(circuit, true), withButtons(circuit, false))
        );
      case 'only_when_light':
        return (
          circuit.parts.some((p) => p.kind === 'ldr') &&
          controlled(g.part, withLight(circuit, 1), withLight(circuit, 0))
        );
    }
  });
}

/** The i18n key and the values for a check's words. */
export function goalWords(g: GoalCheck): {
  key: string;
  part?: string;
  ma?: number;
  count?: number;
} {
  switch (g.check) {
    case 'on':
      return (g.count ?? 1) > 1
        ? { key: `lab_goal_count_${g.part}`, count: g.count ?? 1 }
        : { key: `lab_goal_on_${g.part}` };
    case 'safe':
      return { key: 'lab_goal_safe' };
    case 'max_ma':
      return { key: 'lab_goal_max_ma', part: g.part, ma: g.ma };
    case 'only_when_pressed':
      return { key: `lab_goal_pressed_${g.part}` };
    case 'only_when_light':
      return { key: `lab_goal_light_${g.part}` };
  }
}
