// The CAPS reference (spec docs/specs/caps-reference.md): one file per phase in content/caps,
// checked the same way by the public build, Junior and the back office (CR-1, CR-2).
//
// A code means something different in each phase (C.2 in Grade R is arrows; in Grade 9 block code
// with conditions), so a code is always read together with the item's grades.

export type CapsStatus = 'gazetted' | 'draft';
/**
 * How a code must fit an item's grades inside one phase. "every": the code is taught in each of
 * the item's grades in that phase (Foundation and Senior: CAPS's N/A cells). "one": in at least one
 * of them (the Grades 4–6 draft codes, which name a single grade: RS.6.3 is Grade 6, Term 3).
 */
export type CapsGradeRule = 'every' | 'one';

export interface CapsCode {
  code: string;
  area: string;
  /** In our own words, at most 30 words. */
  summary: string;
  /** Grades it is taught in (CAPS's N/A cells left out); Grade R is 0. */
  grades: number[];
  /** Senior Phase: what the code covers in each grade, when it differs. */
  by_grade?: Record<string, string>;
  /** The terms (1–4) it is taught in, per grade. */
  terms?: Record<string, number[]>;
}

export interface CapsPhase {
  phase: string;
  grades: number[];
  status: CapsStatus;
  grade_rule: CapsGradeRule;
  source: string;
  version: string;
  updated: string;
  grade_notes?: Record<string, Record<string, string>>;
  codes: CapsCode[];
}

/** The form of every code in the reference: C/R/D (Grades R–3 and 7–9) or the Grades 4–6 draft's. */
export const CAPS_CODE = /^((AC|RS|IE|AS|PAT)\.[4-6]\.[1-4]|C\.[1-7]|R\.[1-7]|D\.([1-9]|10))$/;
/** What a code of the right form looks like, for messages. */
export const CAPS_CODE_HINT =
  'CAPS codes look like C.1, R.5 or D.10 (Grades R–3 and 7–9) or RS.4.1 (Grades 4–6)';

const AREAS: Record<string, readonly string[]> = {
  foundation: ['coding', 'robotics', 'digital'],
  intermediate: ['coding', 'robotics', 'internet', 'applications', 'pat'],
  senior: ['coding', 'robotics', 'digital']
};

const words = (s: string) => (s.trim() === '' ? 0 : s.trim().split(/\s+/).length);
const isGrade = (g: unknown): g is number => Number.isInteger(g) && (g as number) >= 0;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Grade R is 0. */
export const gradeName = (g: number): string => (g === 0 ? 'R' : String(g));
const gradeList = (gs: readonly number[]) => gs.map(gradeName).join(', ');

/** Problems with the reference files (CR-1); an empty list means they can be used. */
export function capsReferenceProblems(files: Record<string, unknown>): string[] {
  const p: string[] = [];
  const seenGrades = new Map<number, string>();
  for (const [name, raw] of Object.entries(files)) {
    const at = `content/caps/${name}.json`;
    if (!isObject(raw)) {
      p.push(`${at}: not an object`);
      continue;
    }
    const d = raw as Partial<CapsPhase>;
    if (d.phase !== name) p.push(`${at}: "phase" must be "${name}", the file name`);
    const areas = AREAS[name];
    if (!areas) p.push(`${at}: the phase must be foundation, intermediate or senior`);
    if (!Array.isArray(d.grades) || d.grades.length === 0 || !d.grades.every(isGrade)) {
      p.push(`${at}: "grades" must list the phase's grades (Grade R is 0)`);
    }
    const phaseGrades = Array.isArray(d.grades) ? d.grades.filter(isGrade) : [];
    for (const g of phaseGrades) {
      const other = seenGrades.get(g);
      if (other) p.push(`${at}: Grade ${gradeName(g)} is in ${other} too`);
      else seenGrades.set(g, name);
    }
    if (d.status !== 'gazetted' && d.status !== 'draft')
      p.push(`${at}: "status" must be gazetted or draft`);
    if (d.grade_rule !== 'every' && d.grade_rule !== 'one')
      p.push(`${at}: "grade_rule" must be every or one`);
    for (const key of ['source', 'version'] as const) {
      if (typeof d[key] !== 'string' || d[key].trim() === '') p.push(`${at}: "${key}" must be set`);
    }
    if (typeof d.updated !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.updated))
      p.push(`${at}: "updated" must be a date like 2026-12-10`);
    if (!Array.isArray(d.codes) || d.codes.length === 0) {
      p.push(`${at}: "codes" must list the phase's codes`);
      continue;
    }
    const seen = new Set<string>();
    for (const c of d.codes as unknown[]) {
      if (!isObject(c) || typeof c.code !== 'string') {
        p.push(`${at}: every code needs a "code"`);
        continue;
      }
      const code = c.code;
      const where = `${at}: ${code}`;
      if (!CAPS_CODE.test(code)) p.push(`${where}: not a CAPS code form we know`);
      if (seen.has(code)) p.push(`${where}: listed twice`);
      seen.add(code);
      if (typeof c.area !== 'string' || !areas?.includes(c.area))
        p.push(`${where}: "area" must be ${(areas ?? []).join(', ')}`);
      if (typeof c.summary !== 'string' || words(c.summary) === 0)
        p.push(`${where}: "summary" must be set`);
      else if (words(c.summary) > 30) p.push(`${where}: the summary is over 30 words`);
      // An empty list is allowed: the code exists in the phase but no grade teaches it (D.10, R–3).
      if (!Array.isArray(c.grades) || !c.grades.every((g) => phaseGrades.includes(g as number)))
        p.push(`${where}: "grades" must be grades of the phase (${gradeList(phaseGrades)})`);
      if (c.by_grade !== undefined) {
        if (!isObject(c.by_grade)) p.push(`${where}: "by_grade" must map grades to summaries`);
        else
          for (const [g, s] of Object.entries(c.by_grade)) {
            if (!phaseGrades.includes(Number(g)))
              p.push(`${where}: by_grade has Grade ${g}, not in the phase`);
            if (typeof s !== 'string' || words(s) === 0 || words(s) > 30)
              p.push(`${where}: the Grade ${g} summary must be 1 to 30 words`);
          }
      }
      if (c.terms !== undefined) {
        if (!isObject(c.terms)) p.push(`${where}: "terms" must map grades to terms`);
        else
          for (const [g, ts] of Object.entries(c.terms)) {
            if (!Array.isArray(c.grades) || !c.grades.includes(Number(g)))
              p.push(`${where}: terms for Grade ${g}, which the code isn't taught in`);
            if (
              !Array.isArray(ts) ||
              ts.length === 0 ||
              !ts.every((t) => Number.isInteger(t) && t >= 1 && t <= 4)
            )
              p.push(`${where}: the Grade ${g} terms must be 1 to 4`);
          }
      }
    }
  }
  return p;
}

/**
 * Problems with an item's CAPS codes read with its grades (CR-3): an unknown code, a code that
 * isn't in the phase of any of the item's grades, or one CAPS doesn't teach in them. An item
 * spanning two phases (e.g. Grades 3–4) may mix codes: each is checked in the phases that have it.
 */
export function capsCodeProblems(
  phases: readonly CapsPhase[],
  codes: readonly string[],
  grades: readonly number[]
): string[] {
  const out: string[] = [];
  for (const code of codes) {
    if (!CAPS_CODE.test(code)) {
      out.push(
        `"${code}" is not a CAPS code (C.1–7, R.1–7, D.1–10; Grades 4–6: AC, RS, IE, AS or PAT.<grade>.<term>)`
      );
      continue;
    }
    let found = false;
    for (const phase of phases) {
      const inPhase = grades.filter((g) => phase.grades.includes(g));
      const entry = phase.codes.find((c) => c.code === code);
      if (!inPhase.length || !entry) continue;
      found = true;
      if (phase.grade_rule === 'every') {
        const off = inPhase.filter((g) => !entry.grades.includes(g));
        if (off.length) out.push(`${code} isn't taught in Grade ${gradeList(off)} (CAPS: N/A)`);
      } else if (!inPhase.some((g) => entry.grades.includes(g))) {
        out.push(
          `${code} is a Grade ${gradeList(entry.grades)} code: add Grade ${gradeList(entry.grades)} or remove it`
        );
      }
    }
    if (!found) out.push(`${code} isn't a CAPS code for Grade ${gradeList(grades)}`);
  }
  return out;
}

/** The phases still built from a draft CAPS (go-live check, spec §2). */
export function draftPhases(phases: readonly CapsPhase[]): CapsPhase[] {
  return phases.filter((p) => p.status === 'draft');
}

/** The go-live message for draft phases, or null when every phase is gazetted. */
export function goLiveProblem(phases: readonly CapsPhase[]): string | null {
  const drafts = draftPhases(phases);
  if (!drafts.length) return null;
  return `CAPS reference: ${drafts
    .map((p) => `${p.phase} (Grades ${gradeList(p.grades)}, ${p.version})`)
    .join(
      ', '
    )} still comes from a draft CAPS. Replace it with the gazetted version before go-live (docs/specs/caps-reference.md §2).`;
}

/** One item with CAPS codes, for the build's report: where it lives, its codes and its grades. */
export interface CapsItem {
  where: string;
  codes: readonly string[];
  grades: readonly number[];
}

/**
 * The CAPS report (CR-6): every item whose codes don't fit the reference, in one list, so an
 * update to the reference shows editors everything to fix at once. Empty when all fit.
 */
export function capsReport(phases: readonly CapsPhase[], items: readonly CapsItem[]): string[] {
  const lines = items.flatMap((item) =>
    capsCodeProblems(phases, item.codes, item.grades).map((p) => `${item.where}: caps: ${p}`)
  );
  if (!lines.length) return [];
  const versions = phases.map((p) => `${p.phase} ${p.version} (${p.updated})`).join(', ');
  return [
    `CAPS codes that don't fit the reference (${versions}); fix each item or the reference:`,
    ...lines
  ];
}
