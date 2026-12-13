// Content → Lessons → Start from a project (project library PL-10): a published community project
// becomes the first draft of an official lesson. The draft is a new lesson file on its own branch,
// opened as a pull request through the GitHub App; it starts as `status: draft` with every line a
// person has to write marked "To write", so the normal review and build test apply before it can
// go live. The contributor is credited in the Teacher notes with the name the project shows in the
// library. Only what the public project page shows is used (library_public_project): no photos
// (they stay in the evidence store), no account details.

export interface PublicProject {
  id: string;
  title: string;
  description: string;
  difficulty: number;
  phase: number;
  grades: number[];
  machines: string[];
  electronics: string[];
  parts: { part: string; qty: number }[];
  safety_notes: string[];
  adult_help: boolean;
  credit_name: string;
  credit_org: string | null;
  steps: { body: string }[];
}

export interface CataloguePart {
  id: string;
  zar: [number, number];
}

/** Ids of official lessons that are not Junior (Junior lessons need missions: start those by hand). */
const LESSON_ID = /^p[1-3]-[a-z]+-\d{2}$/;

const TO_WRITE = 'To write';

/** Why this id can't be used for a draft of this project, or null. */
export function lessonIdProblem(
  id: string,
  phase: number,
  taken: ReadonlySet<string>
): string | null {
  if (phase === 0)
    return 'Junior projects can’t start a lesson here: Junior lessons need missions, so start one by hand.';
  if (!LESSON_ID.test(id)) return 'Lesson ids look like p1-crank-02 (phase, mechanism, number).';
  if (Number(id[1]) !== phase)
    return `This project is phase ${String(phase)}: the id starts with p${String(phase)}-.`;
  if (taken.has(id)) return 'A lesson with this id already exists.';
  return null;
}

/** A YAML scalar for any text: JSON strings are valid YAML, so quotes and colons stay safe. */
const y = (text: string): string => JSON.stringify(text.replace(/\s+/g, ' ').trim());

/** Learner text in the Markdown body: one line; headings, HTML and links show as plain text. */
const md = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .replace(/^#+\s*/, '')
    .replace(/([\\[\]`*_])/g, '\\$1')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .trim();

/** About how long the lesson takes, from the project's difficulty (a reviewer changes it). */
const MINUTES = [45, 60, 90] as const;

/** The draft lesson file (content/lessons/<id>/index.md) for a published project. */
export function lessonFromProject(
  p: PublicProject,
  id: string,
  names: Readonly<Record<string, string>>,
  catalogue: readonly CataloguePart[]
): string {
  const partName = (part: string) =>
    names[`part_${part.replaceAll('-', '_')}_name`] ?? part.replaceAll('-', ' ');
  const prices = new Map(catalogue.map((c) => [c.id, c.zar]));
  const known = p.parts.filter((x) => prices.has(x.part));
  // The top of each catalogue range, so the estimate is never too low.
  const cost = known.reduce((sum, x) => sum + (prices.get(x.part)?.[1] ?? 0) * x.qty, 0);
  const grades = p.grades.filter((g) => g >= 1);
  const mechanism = p.machines[0] ?? p.electronics[0] ?? 'mechanism';
  const parts =
    known.length > 0
      ? known.map(
          (x) => `  - { item: ${y(partName(x.part))}, qty: ${String(x.qty)}, part: ${x.part} }`
        )
      : [`  - { item: ${y(`${TO_WRITE}: the parts`)}, qty: 1 }`];
  const notes =
    p.safety_notes.length > 0
      ? p.safety_notes.map((n) => `    - ${y(n)}`)
      : [`    - ${y(`${TO_WRITE}: at least one safety note`)}`];
  const steps = p.steps.map((s, i) => `${String(i + 1)}. ${md(s.body)}`);
  const write = (what: string) => `${TO_WRITE}: ${what}.`;
  const front = [
    '---',
    `id: ${id}`,
    `title: ${y(p.title)}`,
    `phase: ${String(p.phase)}`,
    `grades: [${(grades.length > 0 ? grades : [4]).join(', ')}]`,
    `mechanism: ${mechanism}`,
    `history: ${y(`${TO_WRITE}: one brief fact from history, checked by the reviewer`)}`,
    `machines: [${p.machines.join(', ')}]`,
    `electronics: [${p.electronics.join(', ')}]`,
    'syllabus_links: []',
    `duration_minutes: ${String(MINUTES[Math.min(Math.max(p.difficulty, 1), 3) - 1])}`,
    `cost_estimate_zar: ${String(cost)}`,
    'parts:',
    ...parts,
    'outcomes:',
    `  - ${y(`${TO_WRITE}: what learners will know`)}`,
    `  - ${y(`${TO_WRITE}: what learners will be able to do`)}`,
    'concepts: []',
    'safety:',
    `  adult_help: ${String(p.adult_help)}`,
    '  notes:',
    ...notes,
    'assessment:',
    `  - ${y(`I can ${TO_WRITE.toLowerCase()}: the first check`)}`,
    `  - ${y(`I can ${TO_WRITE.toLowerCase()}: the second check`)}`,
    `  - ${y(`I can ${TO_WRITE.toLowerCase()}: the third check`)}`,
    'prerequisites: []',
    'next: null',
    'templates: []',
    'status: draft',
    'ai_generated: false',
    'reviewed_by: null',
    'build_tested_by: null',
    '---'
  ];
  const body = [
    '',
    '## Predict',
    '',
    write('what learners look at and predict before they build'),
    '',
    `The project in the maker's words: ${md(p.description)}`,
    '',
    '## Run',
    '',
    write('the build, in short steps with pictures (numbered callouts, no words in pictures)'),
    ...(steps.length > 0 ? ['', 'The maker’s steps:', '', ...steps] : []),
    '',
    '## Investigate',
    '',
    write('questions that make learners look at how the mechanism works'),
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
    `This lesson grew from the community project “${md(p.title)}” by ${md(p.credit_name)}` +
      `${p.credit_org ? ` (${md(p.credit_org)})` : ''}: /projects/${p.id}/. Keep this credit when ` +
      'the lesson is published. The project is shared under CC BY-SA 4.0, so this lesson stays ' +
      'under CC BY-SA 4.0 too (not CC BY-NC-SA like our own lessons).',
    ''
  ];
  return [...front, ...body].join('\n');
}

/** The branch the draft goes on (admin/…, like every back-office change). */
export function draftBranch(id: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `admin/project-lesson-${id}-${stamp}`;
}

/** Lesson ids with a draft waiting in an open pull request, so one id is never started twice. */
export function waitingDrafts(branches: readonly string[]): Set<string> {
  const re = /^admin\/project-lesson-(.+)-\d{8}-\d{6}$/;
  return new Set(branches.flatMap((b) => re.exec(b)?.[1] ?? []));
}

/** A project id from a pasted id or a /projects/<id>/ link. */
export function projectIdFrom(input: string): string | null {
  const m = /([0-9a-f]{32})/.exec(input.trim().toLowerCase());
  return m?.[1] ?? null;
}

/** The first free lesson id for this phase and mechanism, e.g. p1-crank-02. */
export function suggestId(p: PublicProject, taken: ReadonlySet<string>): string {
  const phase = Math.min(Math.max(p.phase, 1), 3);
  const word = (p.machines[0] ?? p.electronics[0] ?? 'project').replace(/[^a-z]/g, '') || 'project';
  for (let n = 1; n < 100; n++) {
    const id = `p${String(phase)}-${word}-${String(n).padStart(2, '0')}`;
    if (!taken.has(id)) return id;
  }
  return `p${String(phase)}-${word}-99`;
}
