// The checks a foundation lesson's translation passes before it is stored (foundations FO-15,
// FO-c4b; ADR-0028): our own translation format (apps/web/src/lessons/schema.ts), only the words,
// matched against the English lesson: the same number of outcomes, concepts, parts, safety notes
// and assessment items, the Try at home question when the English has one, and the lesson text
// with the same sections and pictures. The facts (grades, minutes, parts' quantities) stay the
// English lesson's.
import languages from '../../../content/i18n/languages.json';
import { translationSchema } from '../../web/src/lessons/schema';
import { checkPictures } from './check';
import { wordProblems } from './safety';

export type Words = Record<string, unknown>;
export type CheckedTranslation = { ok: true; words: Words } | { ok: false; problems: string[] };

/** The site's languages a lesson can be translated into (everything but English). */
export const LANGUAGES: readonly string[] = languages.languages
  .map((l) => l.code)
  .filter((c) => c !== 'en');

/** The words a translation may carry (no template, check, shot or program words: none yet). */
const WORDS = [
  'title',
  'history',
  'outcomes',
  'concepts',
  'parts',
  'safety_notes',
  'assessment',
  'home_question'
] as const;

const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const headings = (body: string) => body.match(/^##\s+\S.*$/gm)?.length ?? 0;
const pictures = (body: string) =>
  [...body.matchAll(/\(picture:([a-z0-9][a-z0-9-]{0,38}\.(?:webp|jpg))\)/g)]
    .map((m) => m[1] ?? '')
    .sort()
    .join();

/** Check a translation's words and text against the English lesson's front matter and text. */
export function checkTranslation(
  lang: unknown,
  words: unknown,
  body: unknown,
  english: { front: Words; body: string }
): CheckedTranslation {
  if (typeof lang !== 'string' || !LANGUAGES.includes(lang)) {
    return { ok: false, problems: ['Choose one of the site’s languages'] };
  }
  if (typeof words !== 'object' || words === null || Array.isArray(words)) {
    return { ok: false, problems: ['The translated words are missing'] };
  }
  if (typeof body !== 'string' || body.trim() === '') {
    return { ok: false, problems: ['The translated lesson text is missing'] };
  }
  const given = words as Words;
  const problems = Object.keys(given)
    .filter((k) => !(WORDS as readonly string[]).includes(k))
    .map((k) => `${k}: not part of a foundation lesson's translation`);
  const kept = Object.fromEntries(WORDS.filter((k) => k in given).map((k) => [k, given[k]]));
  const parsed = translationSchema.safeParse({
    ...kept,
    translated_from: '0'.repeat(16),
    status: 'draft',
    ai_generated: false,
    reviewed_by: null
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push(`${issue.path.join('.') || 'words'}: ${issue.message}`);
    }
    return { ok: false, problems };
  }
  const en = english.front;
  const enSafety = (en['safety'] as { notes?: unknown } | undefined)?.notes;
  const pairs: [string, unknown, unknown][] = [
    ['outcomes', en['outcomes'], parsed.data.outcomes],
    ['concepts', en['concepts'], parsed.data.concepts],
    ['parts', en['parts'], parsed.data.parts],
    ['safety_notes', enSafety, parsed.data.safety_notes],
    ['assessment', en['assessment'], parsed.data.assessment]
  ];
  for (const [name, a, b] of pairs) {
    if (count(a) !== count(b)) {
      problems.push(`${name}: the English lesson has ${count(a)}, this has ${count(b)}`);
    }
  }
  if (Boolean(en['home_question']) !== Boolean(parsed.data.home_question)) {
    problems.push(
      en['home_question']
        ? 'home_question: the English lesson has a Try at home question'
        : 'home_question: the English lesson has no Try at home question'
    );
  }
  if (headings(body) !== headings(english.body)) {
    problems.push(
      `The lesson text has ${headings(body)} sections (## headings); the English has ${headings(english.body)}`
    );
  }
  if (pictures(body) !== pictures(english.body)) {
    problems.push('The lesson text must show the same pictures as the English');
  }
  problems.push(...checkPictures(body));
  // FO-16 on the translated words too (the warning words cover English and some isiZulu).
  const d = parsed.data;
  const texts = [
    d.title ?? '',
    d.history ?? '',
    ...(d.outcomes ?? []),
    ...(d.concepts ?? []),
    ...(d.parts ?? []).flatMap((p) => [p.item ?? '', p.substitute ?? '']),
    ...(d.safety_notes ?? []),
    ...(d.assessment ?? []),
    d.home_question ?? '',
    body
  ].filter(Boolean);
  const adultHelp = (en['safety'] as { adult_help?: unknown } | undefined)?.adult_help === true;
  problems.push(...wordProblems(texts, adultHelp));
  if (problems.length) return { ok: false, problems };
  // Only the words given, without the format's own fields or its empty defaults.
  const clean = Object.entries(parsed.data).filter(
    ([k]) => (WORDS as readonly string[]).includes(k) && k in given
  );
  return { ok: true, words: Object.fromEntries(clean) };
}

/** The hash of what was checked: the words, then the text. */
export async function translationHash(words: Words, body: string): Promise<string> {
  const data = new TextEncoder().encode(`${JSON.stringify(words)}\n${body}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
