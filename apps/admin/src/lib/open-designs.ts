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

/** The first draft of the lesson for an accepted find, with its source block (OD-2). */
export function lessonFromFind(f: Find, id: string, changes: string): string {
  const phase = Number(id[1]);
  const write = (what: string) => `${TO_WRITE}: ${what}.`;
  const front = [
    '---',
    `id: ${id}`,
    `title: ${y(f.title)}`,
    `phase: ${String(phase)}`,
    'grades: [4, 5]',
    'mechanism: mechanism',
    `history: ${y(`${TO_WRITE}: one brief fact from history, checked by the reviewer`)}`,
    'machines: []',
    'electronics: []',
    'syllabus_links: []',
    'caps: []',
    'duration_minutes: 60',
    'cost_estimate_zar: 0',
    'parts:',
    `  - { item: ${y(`${TO_WRITE}: the parts, named from the catalogue`)}, qty: 1 }`,
    'outcomes:',
    `  - ${y(`${TO_WRITE}: what learners will know`)}`,
    `  - ${y(`${TO_WRITE}: what learners will be able to do`)}`,
    'concepts: []',
    'safety:',
    '  adult_help: true',
    '  notes:',
    `    - ${y(`${TO_WRITE}: at least one safety note (battery only, low voltage, an adult cuts)`)}`,
    'assessment:',
    `  - ${y(`I can ${TO_WRITE.toLowerCase()}: the first check`)}`,
    `  - ${y(`I can ${TO_WRITE.toLowerCase()}: the second check`)}`,
    `  - ${y(`I can ${TO_WRITE.toLowerCase()}: the third check`)}`,
    'prerequisites: []',
    'next: null',
    'templates: []',
    `hardware: ${phase >= 2 ? 'microbit-motor' : 'none'}`,
    'status: draft',
    'ai_generated: false',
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
