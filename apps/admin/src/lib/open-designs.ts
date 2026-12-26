// Content → Open designs (open designs spec OD-13, OD-21, OD-22; OD-a3a): the register of finds and
// the adapt workflow. A content editor adds a find with its licence evidence, accepts it or says
// why it can't be adapted, then starts its lesson: a pull request with
// content/open-designs/<id>/index.md in our lesson format, carrying the source block (OD-2), as
// `status: draft` with every line a person writes marked "To write". The normal review and build
// test apply before it goes live. Published and withdrawn come from the repository, never typed.

/** The licences we may adapt (OD-3), as the site's build check and the database take them. */
export const LICENCES: readonly string[] = ['4.0', '3.0', '2.5', '2.0'].flatMap((v) =>
  ['CC BY', 'CC BY-SA', 'CC BY-NC', 'CC BY-NC-SA'].map((l) => `${l} ${v}`)
);

export const REASONS = {
  material: 'Material (can’t be made from cardboard and cheap parts)',
  controller: 'Controller (can’t move to one of our boards)',
  safety: 'Safety (voltage, batteries, large servos or tools)',
  too_complex: 'Too complex for our learners',
  cost: 'Costs too much',
  licence_doubt: 'Doubt about the licence'
} as const;
export type Reason = keyof typeof REASONS;
export const isReason = (r: string): r is Reason => Object.hasOwn(REASONS, r);

export interface Find {
  id: string;
  title: string;
  maker: string;
  url: string;
  licence: string | null;
  permission: string | null;
  licence_evidence: string;
  checked_on: string;
  status: 'candidate' | 'accepted' | 'cant_adapt' | 'adapted';
  reason: Reason | null;
  reason_note: string | null;
  lesson_id: string | null;
  changes: string | null;
  maker_contact: string | null;
  replies: string | null;
  found_at: string;
  /** Set when the finder saved it (OD-b1): its source, run, summary and rank (0 to 10). */
  source_id?: string | null;
  run_id?: string | null;
  summary?: string | null;
  rank?: number | null;
  /** The recheck's flag (OD-20), until a person clears it. */
  recheck?: 'gone' | 'licence_changed' | null;
  recheck_seen?: string | null;
}

export type Shown = Find['status'] | 'published' | 'withdrawn';

export const STATUS_LABELS: Record<Shown, string> = {
  candidate: 'Candidate',
  accepted: 'Accepted',
  cant_adapt: 'Can’t adapt',
  adapted: 'Adapted (lesson started)',
  published: 'Published',
  withdrawn: 'Withdrawn'
};

/** The status the register shows: the repository decides published and withdrawn. */
export function shownStatus(
  f: Find,
  published: ReadonlySet<string>,
  withdrawn: ReadonlySet<string>
): Shown {
  if (f.status === 'adapted' && f.lesson_id) {
    if (withdrawn.has(f.lesson_id)) return 'withdrawn';
    if (published.has(f.lesson_id)) return 'published';
  }
  return f.status;
}

/** Open design lessons use the ids of our own lessons (never Junior), and never one taken. */
const ID = /^p[1-3]-[a-z]+-\d{2}$/;

export function designIdProblem(id: string, taken: ReadonlySet<string>): string | null {
  if (!ID.test(id)) return 'Ids look like p1-arm-01 (phase, mechanism, number).';
  if (taken.has(id)) return 'A lesson or open design already has this id.';
  return null;
}

/** A free id for a phase and a word from the title. */
export function suggestDesignId(f: Find, phase: number, taken: ReadonlySet<string>): string {
  const word =
    f.title
      .toLowerCase()
      .split(/[^a-z]+/)
      .find((w) => w.length >= 3 && !['the', 'and', 'cardboard', 'robot'].includes(w)) ?? 'design';
  for (let n = 1; n < 100; n++) {
    const id = `p${String(phase)}-${word}-${String(n).padStart(2, '0')}`;
    if (!taken.has(id)) return id;
  }
  return `p${String(phase)}-${word}-99`;
}

/** A YAML scalar for any text: JSON strings are valid YAML. */
const y = (text: string): string => JSON.stringify(text.replace(/\s+/g, ' ').trim());

const TO_WRITE = 'To write';

/** An AI draft of an adaptation (migration 0488; the helper's lesson format). */
export interface AiDraft {
  front: Record<string, unknown>;
  body: string;
}

const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

/**
 * The first draft of the lesson for an accepted find, with its source block (OD-2). By hand,
 * every line a person writes says "To write" and it starts as a draft; from an AI draft (OD-14)
 * the words come from the draft, it is marked AI-generated and goes straight to review.
 */
export function lessonFromFind(f: Find, id: string, changes: string, ai?: AiDraft): string {
  const phase = Number(id[1]);
  const write = (what: string) => `${TO_WRITE}: ${what}.`;
  const d = ai?.front ?? {};
  const list = (key: string, fallback: string[], min: number) => {
    const got = strs(d[key]);
    return (got.length >= min ? got : fallback).map((x) => `  - ${y(x)}`);
  };
  const grades = Array.isArray(d['grades'])
    ? d['grades'].filter((g): g is number => Number.isInteger(g) && g >= 1 && g <= 12)
    : [];
  const safety = (d['safety'] ?? {}) as { adult_help?: unknown; notes?: unknown };
  const notes = strs(safety.notes);
  const parts = Array.isArray(d['parts'])
    ? (d['parts'] as { item?: unknown; qty?: unknown; substitute?: unknown }[]).flatMap((p) =>
        typeof p.item === 'string' && p.item.trim()
          ? [
              `  - { item: ${y(p.item)}, qty: ${String(Number.isInteger(p.qty) ? p.qty : 1)}` +
                `${typeof p.substitute === 'string' && p.substitute.trim() ? `, substitute: ${y(p.substitute)}` : ''} }`
            ]
          : []
      )
    : [];
  const text = (key: string, fallback: string) =>
    typeof d[key] === 'string' && d[key].trim() ? d[key] : fallback;
  const mechanism = text('mechanism', 'mechanism')
    .toLowerCase()
    .replace(/[^a-z-]/g, '');
  const front = [
    '---',
    `id: ${id}`,
    `title: ${y(text('title', f.title))}`,
    `phase: ${String(phase)}`,
    `grades: [${(grades.length ? grades : [4, 5]).join(', ')}]`,
    `mechanism: ${mechanism || 'mechanism'}`,
    `history: ${y(text('history', `${TO_WRITE}: one brief fact from history, checked by the reviewer`))}`,
    'machines: []',
    'electronics: []',
    'syllabus_links: []',
    'caps: []',
    'duration_minutes: 60',
    'cost_estimate_zar: 0',
    'parts:',
    ...(parts.length
      ? parts
      : [`  - { item: ${y(`${TO_WRITE}: the parts, named from the catalogue`)}, qty: 1 }`]),
    'outcomes:',
    ...list(
      'outcomes',
      [`${TO_WRITE}: what learners will know`, `${TO_WRITE}: what learners will be able to do`],
      2
    ),
    `concepts: [${strs(d['concepts'])
      .map((c) => y(c))
      .join(', ')}]`,
    'safety:',
    `  adult_help: ${String(ai ? safety.adult_help === true : true)}`,
    '  notes:',
    ...(notes.length
      ? notes
      : [`${TO_WRITE}: at least one safety note (battery only, low voltage, an adult cuts)`]
    ).map((n) => `    - ${y(n)}`),
    'assessment:',
    ...list(
      'assessment',
      [1, 2, 3].map(
        (n) =>
          `I can ${TO_WRITE.toLowerCase()}: the ${['first', 'second', 'third'][n - 1] ?? ''} check`
      ),
      3
    ),
    'prerequisites: []',
    'next: null',
    'templates: []',
    `hardware: ${phase >= 2 ? 'microbit-motor' : 'none'}`,
    `status: ${ai ? 'in_review' : 'draft'}`,
    `ai_generated: ${String(Boolean(ai))}`,
    'reviewed_by: null',
    'build_tested_by: null',
    'source:',
    `  title: ${y(f.title)}`,
    `  maker: ${y(f.maker)}`,
    `  url: ${y(f.url)}`,
    // A permission-only design says licence: permission (the site's build check, OD-3).
    `  licence: ${y(f.licence ?? 'permission')}`,
    `  licence_evidence: ${y(f.licence_evidence)}`,
    `  checked_on: "${f.checked_on.slice(0, 10)}"`,
    `  permission: ${f.permission ? y(f.permission) : 'null'}`,
    `  changes: ${y(changes)}`,
    '---'
  ];
  if (ai) return [...front, '', ai.body.trim(), ''].join('\n');
  const body = [
    '',
    '## Predict',
    '',
    write('what learners look at and predict before they build'),
    '',
    '## Run',
    '',
    write(
      'the build on our board and our A4 template, in short steps with pictures (numbered callouts, no words in pictures)'
    ),
    '',
    '## Investigate',
    '',
    write('questions that make learners look at how it works'),
    '',
    '## Modify',
    '',
    write('one change learners make and test'),
    '',
    '## Make',
    '',
    write('a new build learners design with what they learnt'),
    '',
    '## Teacher notes',
    '',
    write(
      'tips for running the lesson. The credit line and licence are shown from the source block; keep them'
    ),
    ''
  ];
  return [...front, ...body].join('\n');
}

/** The branch the draft goes on (admin/…, like every back-office change). */
export function designBranch(id: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `admin/open-design-${id}-${stamp}`;
}

/** Ids with a draft waiting in an open pull request, so one id is never started twice. */
export function waitingDesigns(branches: readonly string[]): Set<string> {
  const re = /^admin\/open-design-(.+)-\d{8}-\d{6}$/;
  return new Set(branches.flatMap((b) => re.exec(b)?.[1] ?? []));
}

// The finder (open designs OD-15 to OD-18, OD-20; OD-b1, migration 0499).

export interface Source {
  id: string;
  name: string;
  home_url: string;
  access: 'api' | 'feed';
  terms_url: string | null;
  terms_note: string | null;
  terms_checked_on: string | null;
  in_use: boolean;
}

export interface FinderRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'done' | 'failed' | 'switched_off';
  cap_cents: number;
  cost_cents: number;
  over_cap: boolean;
  seen: number;
  saved: number;
  skipped_licence: number;
  skipped_duplicate: number;
  skipped_off_topic: number;
  skipped_over_limit: number;
  rechecked: number;
  flagged: number;
  failure: 'source' | 'cap' | 'error' | null;
}

export const ACCESS_LABELS: Record<Source['access'], string> = {
  api: 'Official API',
  feed: 'Official feed'
};

const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

/** One line about a run, for the back office. */
export function runLine(r: FinderRun): string {
  const when = r.started_at.slice(0, 10);
  if (r.status === 'running') return `${when}: running (cap ${rand(r.cap_cents)}).`;
  if (r.status === 'switched_off') return `${when}: stopped, the finder was switched off.`;
  const skipped =
    `skipped ${String(r.skipped_licence)} for the licence, ${String(r.skipped_duplicate)} ` +
    `already known, ${String(r.skipped_off_topic)} off-topic` +
    (r.skipped_over_limit ? `, ${String(r.skipped_over_limit)} past the 20 best` : '');
  const cost = `${rand(r.cost_cents)} of ${rand(r.cap_cents)}${r.over_cap ? ' (over the cap)' : ''}`;
  const recheck = `rechecked ${String(r.rechecked)}, ${String(r.flagged)} flagged`;
  const failed = r.status === 'failed' ? ` Failed (${r.failure ?? 'error'}).` : '';
  return `${when}: ${String(r.seen)} seen, ${String(r.saved)} saved; ${skipped}; ${recheck}; ${cost}.${failed}`;
}

export const RECHECK_LABELS: Record<NonNullable<Find['recheck']>, string> = {
  gone: 'The original is no longer there',
  licence_changed: 'The licence has changed'
};

/** Candidates the finder saved come first, best ranked first; a person's finds keep their order. */
export function rankCandidates(finds: readonly Find[]): Find[] {
  return [...finds].sort((a, b) => (b.rank ?? -1) - (a.rank ?? -1));
}

/** Keywords typed one per line or with commas, trimmed, without repeats. */
export function parseKeywords(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\n,]+/)
        .map((k) => k.trim())
        .filter((k) => k.length >= 3)
    )
  ];
}
