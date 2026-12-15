// Content → Lab circuits (electronics lab EL-e1): starting circuits for the electronics lab
// (content/circuits/<id>.json), reviewed and published like badges. A decision changes only the
// file's "status" and "reviewed_by" lines (ADR-0012 condition 2); a circuit has no build test
// (the solver checks it at build; real builds go through its lessons and the test plan).
import type { ContentKind, Item, StatusChange } from './kinds';

export interface CircuitSummary extends Item {
  /** "battery, resistor, LED" */
  parts: string;
  wires: number;
  /** The challenge's checks in plain words; empty when it has none. */
  goal: string[];
  /** How many steps its guided build has (EL-24); 0 when it has none. */
  steps: number;
}

const STATUS_LINE = /^\s*"(status|reviewed_by)":/;

const GOAL_WORDS: Record<string, string> = {
  on: 'is on (lit, sounding or turning)',
  only_when_pressed: 'is on only while the switch is on or the button is pressed',
  only_when_light: 'is on only when light shines on the light sensor'
};

/** A challenge check in plain words, for the reviewer. */
export function describeCheck(c: unknown): string {
  const g = (c ?? {}) as Record<string, unknown>;
  switch (g['check']) {
    case 'safe':
      return 'Nothing burns out or gets hot';
    case 'max_ma':
      return `At most ${String(g['ma'])} mA through every ${String(g['part'])}`;
    case 'on':
      return Number(g['count'] ?? 1) > 1
        ? `${String(g['count'])} of the ${String(g['part'])}s are on`
        : `A ${String(g['part'])} ${GOAL_WORDS['on'] ?? ''}`;
    case 'only_when_light':
    case 'only_when_pressed':
      return `A ${String(g['part'])} ${GOAL_WORDS[g['check']] ?? ''}`;
    default:
      return 'Unknown check';
  }
}

export function summariseCircuit(id: string, text: string): CircuitSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const circuit = (spec['circuit'] ?? {}) as { parts?: { kind?: unknown }[]; wires?: unknown[] };
  const goal = Array.isArray(spec['goal']) ? spec['goal'] : [];
  return {
    id,
    title: id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // No build test: "n/a" keeps that decision off the page.
    buildTestedBy: 'n/a',
    parts: (circuit.parts ?? []).map((p) => String(p.kind)).join(', '),
    wires: (circuit.wires ?? []).length,
    goal: goal.map(describeCheck),
    steps: Array.isArray(spec['guide']) ? spec['guide'].length : 0
  };
}

/** The circuit file with new status lines; throws if a line is missing. */
export function withCircuitStatus(text: string, change: StatusChange): string {
  let out = text;
  const set = (key: string, value: string | null) => {
    const re = new RegExp(`^(\\s*)"${key}":.*?(,?)$`, 'm');
    if (!re.test(out)) throw new Error(`circuit file has no "${key}" line`);
    out = out.replace(
      re,
      (_m, indent: string, comma: string) => `${indent}"${key}": ${JSON.stringify(value)}${comma}`
    );
  };
  if (change.status !== undefined) set('status', change.status);
  if (change.reviewedBy !== undefined) set('reviewed_by', change.reviewedBy?.trim() ?? null);
  JSON.parse(out);
  return out;
}

/** True when two versions of a circuit file differ only in the status lines. */
export function onlyCircuitStatusChanged(before: string, after: string): boolean {
  const a = before.split('\n');
  const b = after.split('\n');
  if (a.length !== b.length) return false;
  return a.every(
    (line, i) => line === b[i] || (STATUS_LINE.test(line) && STATUS_LINE.test(b[i] ?? ''))
  );
}

export const CIRCUIT_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'electrical_safety',
    label:
      'Electrical safety: AA cells only (at most 6 V), no coin or button cells, no mains; every LED has a resistor unless the lesson is about burning one out on screen'
  },
  {
    key: 'works',
    label: 'Opened in the lab on the drafts preview, it does what its lessons say'
  },
  {
    key: 'goal_fair',
    label:
      'The challenge (if any) can be met with the parts in the tray, and its checks match the lesson'
  },
  {
    key: 'parts_real',
    label: 'It can be built with real, cheap parts on a half-size breadboard (Print wiring)'
  },
  { key: 'age_level', label: 'Right for the grades of the lessons that use it' }
];

export const CIRCUIT: ContentKind<CircuitSummary> = {
  type: 'circuit',
  noun: 'lab circuit',
  path: (id) => `content/circuits/${id}.json`,
  list: { folder: 'content/circuits', entries: 'json-files' },
  summarise: summariseCircuit,
  withStatus: withCircuitStatus,
  onlyStatusChanged: onlyCircuitStatusChanged,
  after: (_c, decision, name) => {
    switch (decision) {
      case 'sent_for_review':
        return { status: 'in_review' };
      case 'approved':
        return { reviewedBy: name, status: 'published' };
      case 'changes_requested':
      case 'unpublished':
        return { status: 'draft', reviewedBy: null };
      case 'build_tested':
        return {};
    }
  },
  checklist: CIRCUIT_CHECKLIST
};
