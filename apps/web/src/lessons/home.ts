// Try at home (parent engagement PE-1, PE-3): the lesson's `## Try at home` section, for the
// family page /home/<lesson>/. Sections are matched by position against the English headings, so
// a translation's translated heading works too.
import { HOME_STEP } from './schema';
import { splitSections } from './slides';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  '#x27': "'"
};

/** True when the lesson (by its English `##` headings) has a Try at home section. */
export const hasHome = (steps: readonly string[]): boolean => steps.includes(HOME_STEP);

/**
 * The Try at home section of a lesson's rendered HTML: its heading in the lesson's language and
 * its HTML, or null when the lesson has none. `steps` are the English headings, by position.
 */
export function homeSection(
  html: string,
  steps: readonly string[]
): { heading: string; html: string } | null {
  const at = steps.indexOf(HOME_STEP);
  if (at < 0) return null;
  return splitSections(html)[at] ?? null;
}

/**
 * The words read aloud on the Try at home page (PE-3): the question, then the steps, as plain
 * text in reading order. Tags are dropped; the page's own text is the source, so nothing is sent
 * anywhere and the phone's speech engine reads it on the device.
 */
export function readingText(question: string, html: string): string {
  const text = html
    .replace(/<img[^>]*>/g, ' ')
    .replace(/<\/(li|p|h3)>/g, '. ')
    .replace(/<[^<>]*>/g, ' ')
    // Entities decoded in one pass, so "&amp;lt;" stays "&lt;" (never decoded twice).
    .replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, name: string) => ENTITIES[name] ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s+\./g, '.')
    .replace(/\.(\s*\.)+/g, '.')
    .replace(/([.?!:])\./g, '$1')
    .trim();
  return `${question} ${text}`.trim();
}
