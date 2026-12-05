// Content → Assessment (docs/specs/assessment.md §4.3, ASM-2b): assessment packs and rubrics are
// reviewed like Electronics maps (a JSON file whose status lines change), each with its own
// checklist and no build test. Approving publishes the file.
//
// A pack also has "status" inside every source (confirmed or pending). Those are rules, not the
// review status: only the file's own top-level lines change here, and the merge check refuses a
// pull request that changes any other line, so confirming a rule always goes to a person on GitHub.
import type { ContentKind, Decision, Item, StatusChange } from './kinds';

/** The file's own status lines: top-level keys, indented by exactly two spaces. */
const TOP_STATUS = /^ {2}"(status|reviewed_by)":/;

/** Sets the top-level status lines of a pack or rubric file; nothing else changes. */
export function withTopStatus(text: string, change: StatusChange): string {
  let out = text;
  const set = (key: string, value: string | null) => {
    const re = new RegExp(`^( {2})"${key}":.*?(,?)$`, 'm');
    if (!re.test(out)) throw new Error(`the file has no top-level "${key}" line`);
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

/** True when two versions differ only in the top-level status lines. */
export function onlyTopStatusChanged(before: string, after: string): boolean {
  const a = before.split('\n');
  const b = after.split('\n');
  if (a.length !== b.length) return false;
  return a.every(
    (line, i) => line === b[i] || (TOP_STATUS.test(line) && TOP_STATUS.test(b[i] ?? ''))
  );
}

const statusOf = (v: unknown): Item['status'] =>
  v === 'in_review' || v === 'published' ? v : 'draft';
const reviewerOf = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

export interface PackSummary extends Item {
  phase: string;
  year: number;
  grades: number[];
  /** "marks" or "observation". */
  kind: string;
  /** Each scheme: its label, whether it is the default, and its source's status. */
  schemes: { id: string; label: string; default: boolean; status: string }[];
  /** How many rules (sources) are still pending. */
  pending: number;
  aiGenerated: boolean;
}

/** Rules a pack holds: every "status" inside a source. */
function countPending(value: unknown): number {
  if (Array.isArray(value)) return value.reduce((n: number, v) => n + countPending(v), 0);
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const here = 'kind' in o && 'ref' in o && o['status'] === 'pending' ? 1 : 0;
    return Object.entries(o).reduce((n, [, v]) => n + countPending(v), here);
  }
  return 0;
}

export function summarisePack(id: string, text: string): PackSummary {
  const p = JSON.parse(text) as Record<string, unknown>;
  const schemes = Array.isArray(p['schemes'])
    ? (p['schemes'] as Record<string, unknown>[]).map((s) => ({
        id: String(s['id']),
        label: String(s['label']),
        default: s['default'] === true,
        status: String((s['source'] as Record<string, unknown> | undefined)?.['status'] ?? '')
      }))
    : [];
  return {
    id,
    title: `${String(p['phase'])} phase, ${String(p['year'])}`,
    status: statusOf(p['status']),
    reviewedBy: reviewerOf(p['reviewed_by']),
    // "n/a": no build test, so the review screen never offers one.
    buildTestedBy: 'n/a',
    phase: String(p['phase']),
    year: Number(p['year']),
    grades: Array.isArray(p['grades']) ? (p['grades'] as number[]) : [],
    kind: String(p['kind']),
    schemes,
    pending: countPending(p),
    aiGenerated: p['ai_generated'] === true
  };
}

export interface RubricSummary extends Item {
  kind: string;
  grades: number[];
  criteria: number;
  aiGenerated: boolean;
}

/** A rubric's title is an i18n key; the English words, when known, are shown instead. */
export function summariseRubric(
  id: string,
  text: string,
  english: Record<string, string> = {}
): RubricSummary {
  const r = JSON.parse(text) as Record<string, unknown>;
  const title = String(r['title']);
  return {
    id,
    title: english[title] ?? id,
    status: statusOf(r['status']),
    reviewedBy: reviewerOf(r['reviewed_by']),
    buildTestedBy: 'n/a',
    kind: String(r['kind']),
    grades: Array.isArray(r['grades']) ? (r['grades'] as number[]) : [],
    criteria: Array.isArray(r['criteria']) ? r['criteria'].length : 0,
    aiGenerated: r['ai_generated'] === true
  };
}

export const PACK_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'sources_right',
    label: 'Every rule names the right document and part of it, in the order of precedence (§2.2)'
  },
  {
    key: 'pending_marked',
    label: 'Rules the pilot district has not confirmed are marked pending, with why'
  },
  {
    key: 'layout_right',
    label: 'Each term’s tasks match the CAPS table (Table 4-9 or 4-12) for this phase'
  },
  {
    key: 'weights_right',
    label: 'The year-mark split and each task’s share are what the table says (shown below)'
  },
  { key: 'scale_right', label: 'The 7-level scale matches the National Protocol' },
  { key: 'rubrics_right', label: 'The rubrics listed fit these grades' },
  { key: 'no_gender', label: 'Nothing in the pack uses gender (§8)' },
  { key: 'ai_read', label: 'I read every rule (required for AI-drafted packs)' }
];

export const RUBRIC_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'matches_annexure',
    label: 'It says what CAPS Annexure B says (in our own plain words)'
  },
  { key: 'plain_words', label: 'A teacher can read it aloud to a learner of these grades' },
  { key: 'levels_distinct', label: 'Each level is clearly different from the next' },
  { key: 'right_grades', label: 'The grades and CAPS codes are right' },
  {
    key: 'every_language',
    label: 'Its words are right in every language the site has (or marked as drafts)'
  },
  { key: 'ai_read', label: 'I read every criterion and level (required for AI-drafted rubrics)' }
];

/** Approving publishes; asking for changes or unpublishing goes back to draft. */
const after = (decision: Decision, name: string | null): StatusChange => {
  switch (decision) {
    case 'sent_for_review':
      return { status: 'in_review' };
    case 'approved':
      return { reviewedBy: name, status: 'published' };
    case 'build_tested':
      return {};
    case 'changes_requested':
    case 'unpublished':
      return { status: 'draft', reviewedBy: null };
  }
};

export const PACKS_FOLDER = 'content/assessment-packs';

/** "senior-2027" ↔ content/assessment-packs/senior/2027.json */
export function packPath(id: string): string {
  const m = /^(foundation|intermediate|senior)-(\d{4})$/.exec(id);
  if (!m) throw new Error(`not an assessment pack id: ${id}`);
  return `${PACKS_FOLDER}/${m[1]}/${m[2]}.json`;
}

export const rubricPath = (id: string) => `${PACKS_FOLDER}/rubrics/${id}.json`;

export const ASSESSMENT_PACK: ContentKind<PackSummary> = {
  type: 'assessment_pack',
  noun: 'assessment pack',
  path: packPath,
  list: { folder: PACKS_FOLDER, entries: 'nested-json-files', skip: ['rubrics'] },
  summarise: summarisePack,
  withStatus: withTopStatus,
  onlyStatusChanged: onlyTopStatusChanged,
  after: (_p, decision, name) => after(decision, name),
  checklist: PACK_CHECKLIST
};

export function makeRubricKind(english: Record<string, string>): ContentKind<RubricSummary> {
  return {
    type: 'rubric',
    noun: 'rubric',
    path: rubricPath,
    list: { folder: `${PACKS_FOLDER}/rubrics`, entries: 'json-files' },
    summarise: (id, text) => summariseRubric(id, text, english),
    withStatus: withTopStatus,
    onlyStatusChanged: onlyTopStatusChanged,
    after: (_r, decision, name) => after(decision, name),
    checklist: RUBRIC_CHECKLIST
  };
}
