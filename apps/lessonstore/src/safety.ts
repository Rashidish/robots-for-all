// The automatic safety checks a foundation lesson passes on every save and before it is signed
// off (foundations spec FO-16), the same rules as our own lessons and the helper's answers:
// no coin or button cells, no mains, no fire or opening lithium cells, blades only with an adult,
// nothing over 6 V, parts from our catalogue that are safe to share, and links only to our own site.
import { unsafeSentence } from '../../../packages/safety/src/check';
import { MAX_VOLTS, shareablePart, type Part } from '../../../packages/settings/src/parts';
import catalogue from '../../../content/parts/catalogue.json';

const PARTS: ReadonlyMap<string, Pick<Part, 'voltage' | 'battery'>> = new Map(
  (catalogue as { parts: (Pick<Part, 'voltage' | 'battery'> & { id: string })[] }).parts.map(
    (p) => [p.id, p]
  )
);

/** Links a lesson may hold: our own pages ("/machines/gear/") and places on the same page. */
export const OWN_LINK = /^(\/(?!\/)[A-Za-z0-9/_\-.~%?=&]*(#[A-Za-z0-9_-]*)?|#[A-Za-z0-9_-]+)$/;

const LINK = /(!?)\[([^\]]*)\]\(([^)\s]*)\)/g;
/**
 * How lesson text warns, besides the helper's own patterns: a "never" that starts a longer list
 * ("Never use coin or button cells, lithium packs or mains") and "keep … away from".
 */
const WARNING = /\b(never|don't|do not|avoid)\b[^.!?]{0,100}$|\baway from\s*$/i;
/** A bare web address written in the text. */
const BARE = /\b(?:https?:\/\/|www\.)\S+/i;
/** "9 V", "12 volts", "3.7V", "3–6 V": every voltage named in words. */
const VOLTAGE = /(\d+(?:[.,]\d+)?)\s*(?:[–-]\s*(\d+(?:[.,]\d+)?)\s*)?(?:v|volts?)\b/gi;

/** Problems with the words of a lesson or translation: safety words, voltages, links. */
export function wordProblems(texts: readonly string[], adultHelp: boolean): string[] {
  const problems: string[] = [];
  for (const text of texts) {
    const unsafe = unsafeSentence(text.replace(LINK, '$2'), adultHelp, WARNING);
    if (unsafe) {
      problems.push(`Safety (${unsafe.rule}): ${unsafe.sentence.slice(0, 80)}`);
    }
    for (const m of text.matchAll(VOLTAGE)) {
      // A range ("2.5–12 V") is a part's rating: it fails only when even its low end is over.
      const over = Number((m[1] ?? '0').replace(',', '.')) > MAX_VOLTS;
      if (over) problems.push(`Safety (voltage): nothing over ${MAX_VOLTS} V: ${m[0]}`);
    }
    for (const m of text.matchAll(LINK)) {
      const href = m[3] ?? '';
      if (m[1] === '!') continue; // pictures: checkPictures allows only the lesson's own
      if (!OWN_LINK.test(href)) problems.push(`Links go only to pages on our site: ${href}`);
    }
    if (BARE.test(text.replace(LINK, ''))) problems.push('Links go only to pages on our site');
  }
  return [...new Set(problems)];
}

type Lesson = {
  title: string;
  history: string;
  outcomes: string[];
  concepts: string[];
  parts: { item: string; part?: string | undefined; substitute?: string | undefined }[];
  safety: { adult_help: boolean; notes: string[] };
  assessment: string[];
  home_question?: string | undefined;
};

/** FO-16 on a lesson that already passed our schema. */
export function safetyProblems(lesson: Lesson, body: string): string[] {
  const problems: string[] = [];
  for (const p of lesson.parts) {
    if (!p.part) continue;
    const known = PARTS.get(p.part);
    if (!known) problems.push(`parts: ${p.part} is not in our parts catalogue`);
    else if (!shareablePart(known)) {
      problems.push(
        `Safety (parts): ${p.part} is over ${MAX_VOLTS} V or a coin, button or lithium cell`
      );
    }
  }
  const words = [
    lesson.title,
    lesson.history,
    ...lesson.outcomes,
    ...lesson.concepts,
    ...lesson.parts.flatMap((p) => [p.item, p.substitute ?? '']),
    ...lesson.safety.notes,
    ...lesson.assessment,
    lesson.home_question ?? '',
    body
  ].filter(Boolean);
  problems.push(...wordProblems(words, lesson.safety.adult_help));
  return [...new Set(problems)];
}
