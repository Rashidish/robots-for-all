// The checks a foundation lesson passes before it is stored (foundations spec FO-10, ADR-0028):
// our own lesson schema and body checks (apps/web/src/lessons/schema.ts), so a foundation lesson
// is our lesson format, plus what foundation lessons can't use yet, plus the automatic safety
// checks (FO-16, ./safety.ts).
import { checkHome, checkPrimm, lessonSchema } from '../../web/src/lessons/schema';
import { safetyProblems } from './safety';

/** Longest lesson body kept (the database agrees). */
export const MAX_BODY = 60_000;

/** Fields the database owns: the lesson's id, its status and who signed it off. */
const OWNED = ['id', 'status', 'reviewed_by', 'build_tested_by', 'ai_generated'] as const;

/**
 * Files in our repo that a foundation lesson can't have yet: templates, starter programs, worlds,
 * labs. Before-and-after checks and hand-ins are keyed by our lesson ids, so they wait too.
 */
const NOT_YET: Record<string, (v: unknown) => boolean> = {
  templates: (v) => Array.isArray(v) && v.length > 0,
  starter_program: (v) => v !== null && v !== undefined,
  world: (v) => v !== null && v !== undefined,
  lab: (v) => v !== null && v !== undefined,
  program_checks: (v) => Array.isArray(v) && v.length > 0,
  checks: (v) => Array.isArray(v) && v.length > 0,
  evidence: (v) => v !== null && v !== undefined
};

export type Front = Record<string, unknown>;
export type Checked = { ok: true; front: Front } | { ok: false; problems: string[] };

/** A stand-in id of the right kind for the schema's checks; the real id is the database's. */
const standIn = (phase: unknown) =>
  phase === 0 ? 'j-foundation-01' : `p${String(phase)}-foundation-01`;

/** Check a lesson: its front matter (an object) and its Markdown body. */
export function checkLesson(front: unknown, body: unknown, aiGenerated: boolean): Checked {
  if (typeof front !== 'object' || front === null || Array.isArray(front)) {
    return { ok: false, problems: ['The lesson facts are missing'] };
  }
  if (typeof body !== 'string' || body.trim() === '') {
    return { ok: false, problems: ['The lesson text is missing'] };
  }
  if (body.length > MAX_BODY) return { ok: false, problems: ['The lesson text is too long'] };
  const problems: string[] = [];
  const given = front as Front;
  for (const [field, used] of Object.entries(NOT_YET)) {
    if (used(given[field])) problems.push(`${field}: not available for foundation lessons yet`);
  }
  const rest = Object.fromEntries(
    Object.entries(given).filter(([k]) => !(OWNED as readonly string[]).includes(k))
  );
  const parsed = lessonSchema.safeParse({
    ...rest,
    id: standIn(given['phase']),
    status: 'draft',
    ai_generated: aiGenerated,
    reviewed_by: null,
    build_tested_by: null
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push(
        issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message
      );
    }
    return { ok: false, problems };
  }
  problems.push(...checkPrimm(body, parsed.data.phase));
  problems.push(...checkHome(body, parsed.data.phase, parsed.data.home_question));
  problems.push(...checkPictures(body));
  problems.push(...safetyProblems(parsed.data, body));
  if (problems.length) return { ok: false, problems };
  const clean: Front = Object.fromEntries(
    Object.entries(parsed.data).filter(([k]) => !(OWNED as readonly string[]).includes(k))
  );
  return { ok: true, front: clean };
}

/** SHA-256 over what was checked: the checker signs off exactly this (migration 0164). */
export async function lessonHash(front: Front, body: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${JSON.stringify(front)}\n${body}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Pictures (FO-c4a): each on a line of its own, `![what it shows](picture:name.webp)`, saying in
 * words what it shows for those who can't see it (WCAG 1.1.1). No pictures from other sites.
 */
export function checkPictures(body: string): string[] {
  const problems: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const text = line.trim();
    if (!text.includes('![')) continue;
    const m = /^!\[([^\]]*)\]\(picture:([a-z0-9][a-z0-9-]{0,38}\.(?:webp|jpg))\)$/.exec(text);
    if (!m) {
      problems.push(
        `A picture goes on a line of its own as ![what it shows](picture:name): ${text.slice(0, 60)}`
      );
    } else if ((m[1] ?? '').trim().length < 3) {
      problems.push(`Say in words what the picture ${m[2] ?? ''} shows`);
    }
  }
  return problems;
}
