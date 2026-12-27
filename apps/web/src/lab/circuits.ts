// Starting circuits for the embedded lab (electronics lab EL-1, EL-b2): content/circuits/<id>.json,
// checked when the site is built like robot worlds. A lesson or Electronics topic names one with
// `lab: <id>`; it opens on the page with that circuit. Circuits are facts (no words), reviewed
// like worlds: the live site shows only published ones, and none that are withdrawn (EL-e1).
import { type Circuit, circuitProblems } from '../../../../packages/circuit/src/model';
import { type GoalCheck, goalProblems } from './goal';
import { type Guide, guideProblems } from './guide';
import { isOff } from '../withdrawn';

const files = import.meta.glob<unknown>('../../../../content/circuits/*.json', {
  eager: true,
  import: 'default'
});

const STATUSES = ['draft', 'in_review', 'published'];

export interface CircuitFile {
  id: string;
  status: 'draft' | 'in_review' | 'published';
  /** Who approved it in the back office (EL-e1). */
  reviewed_by: string | null;
  circuit: Circuit;
  /** A challenge the solver checks (EL-10), optional. */
  goal?: GoalCheck[];
  /** Steps for building it step by step (EL-24), optional. */
  guide?: Guide;
}

/** Every problem in a starting-circuit file, as "<path>: <message>". */
export function circuitFileProblems(file: string, spec: unknown): string[] {
  if (typeof spec !== 'object' || spec === null || Array.isArray(spec))
    return ['$: must be an object'];
  const s = spec as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(s))
    if (!['id', 'status', 'reviewed_by', 'circuit', 'goal', 'guide'].includes(k))
      out.push(`$.${k}: is not a field`);
  if (`${String(s['id'])}.json` !== file) out.push('$.id: must match the file name');
  if (!STATUSES.includes(String(s['status'])))
    out.push('$.status: is required (draft, in_review or published)');
  const by = s['reviewed_by'];
  if (by !== null && (typeof by !== 'string' || !by.trim()))
    out.push("$.reviewed_by: is required (null, or the reviewer's name)");
  else if (s['status'] === 'published' && by === null)
    out.push('$.reviewed_by: a published circuit names its reviewer');
  out.push(...circuitProblems(s['circuit']).map((p) => p.replace(/^\$/, '$.circuit')));
  if ('goal' in s) out.push(...goalProblems(s['goal'], '$.goal'));
  if ('guide' in s && circuitProblems(s['circuit']).length === 0)
    out.push(...guideProblems(s['guide'], s['circuit'] as Circuit));
  return out;
}

/** Every problem in every circuit file, for the build. */
export function circuitsProblems(): string[] {
  return Object.entries(files).flatMap(([path, spec]) => {
    const file = path.split('/').pop() ?? path;
    return circuitFileProblems(file, spec).map((p) => `content/circuits/${file}: ${p}`);
  });
}

const all = (): CircuitFile[] =>
  Object.entries(files).flatMap(([path, spec]) =>
    circuitFileProblems(path.split('/').pop() ?? path, spec).length ? [] : [spec as CircuitFile]
  );

/** Every circuit: whether it's published and has a goal, for checking lab Nuggets (NG-i1). */
export const circuitFacts = (): Map<string, { published: boolean; goal: boolean }> =>
  new Map(
    all().map((c) => [c.id, { published: c.status === 'published', goal: !!c.goal?.length }])
  );

/** The ids of all circuits, for checking `lab:` fields. */
export const circuitIds = (): Set<string> => new Set(all().map((c) => c.id));

/** A starting circuit, if it may be shown on this site (published, or any on the drafts site). */
export function startingCircuit(id: string, showDrafts: boolean): Circuit | null {
  const file = all().find((c) => c.id === id);
  if (!file || (!showDrafts && (file.status !== 'published' || isOff('circuit', id)))) return null;
  return file.circuit;
}

/** A starting circuit's challenge, if it has one and may be shown on this site. */
export function startingGoal(id: string, showDrafts: boolean): GoalCheck[] | null {
  const file = all().find((c) => c.id === id);
  if (!file || (!showDrafts && (file.status !== 'published' || isOff('circuit', id)))) return null;
  return file.goal ?? null;
}

/** A starting circuit's steps (EL-24), if it has them and may be shown on this site. */
export function startingGuide(id: string, showDrafts: boolean): Guide | null {
  const file = all().find((c) => c.id === id);
  if (!file || (!showDrafts && (file.status !== 'published' || isOff('circuit', id)))) return null;
  return file.guide ?? null;
}
