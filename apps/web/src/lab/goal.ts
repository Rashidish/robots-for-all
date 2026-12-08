// Lab challenges (electronics lab EL-10, EL-d2): a starting circuit can set a goal, a short list
// of checks the solver answers ("an LED is lit", "no more than 20 mA through the LED", "the
// buzzer sounds only while the button is pressed"). Checks name a kind of part, not a part id,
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
  | { check: 'on'; part: ActiveKind }
  | { check: 'max_ma'; part: CurrentKind; ma: number }
  | { check: 'safe' }
  | { check: 'only_when_pressed'; part: ActiveKind };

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
      on: ['check', 'part'],
      max_ma: ['check', 'part', 'ma'],
      safe: ['check'],
      only_when_pressed: ['check', 'part']
    };
    const fields = allowed[String(c['check'])];
    if (!fields) {
      out.push(`${at}.check: must be on, max_ma, safe or only_when_pressed`);
      return;
    }
    for (const k of Object.keys(c)) if (!fields.includes(k)) out.push(`${at}.${k}: is not a field`);
    if (c['check'] === 'on' || c['check'] === 'only_when_pressed') {
      if (!(ACTIVE_KINDS as readonly string[]).includes(String(c['part'])))
        out.push(`${at}.part: must be led, buzzer or motor`);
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

/** Whether a part of this kind is doing something (lit, sounding, turning) and not broken. */
function anyOn(circuit: Circuit, s: Solution, kind: ActiveKind): boolean {
  const broken = PROBLEM_PARTS(s);
  return circuit.parts.some(
    (p) => p.kind === kind && !broken.has(p.id) && Math.abs(s.parts[p.id]?.level ?? 0) > 0.05
  );
}

const withButtons = (circuit: Circuit, on: boolean): Circuit => ({
  ...circuit,
  parts: circuit.parts.map((p) => (p.kind === 'button' ? { ...p, props: { ...p.props, on } } : p))
});

/** Whether each check is met by the circuit, in order. */
export function goalMet(circuit: Circuit, goal: GoalCheck[], solution = solve(circuit)): boolean[] {
  return goal.map((g) => {
    switch (g.check) {
      case 'on':
        return anyOn(circuit, solution, g.part);
      case 'safe':
        return circuit.parts.length > 0 && solution.problems.length === 0;
      case 'max_ma': {
        const parts = circuit.parts.filter((p) => p.kind === g.part);
        return (
          parts.length > 0 &&
          parts.every((p) => Math.abs(solution.parts[p.id]?.amps ?? 0) * 1000 <= g.ma)
        );
      }
      case 'only_when_pressed': {
        if (!circuit.parts.some((p) => p.kind === 'button')) return false;
        const pressed = withButtons(circuit, true);
        const released = withButtons(circuit, false);
        return anyOn(pressed, solve(pressed), g.part) && !anyOn(released, solve(released), g.part);
      }
    }
  });
}

/** The i18n key and the values for a check's words. */
export function goalWords(g: GoalCheck): { key: string; part?: string; ma?: number } {
  switch (g.check) {
    case 'on':
      return { key: `lab_goal_on_${g.part}` };
    case 'safe':
      return { key: 'lab_goal_safe' };
    case 'max_ma':
      return { key: 'lab_goal_max_ma', part: g.part, ma: g.ma };
    case 'only_when_pressed':
      return { key: `lab_goal_pressed_${g.part}` };
  }
}
