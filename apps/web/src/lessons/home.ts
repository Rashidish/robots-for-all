// Try at home (parent engagement PE-1, PE-3): the lesson's `## Try at home` section, for the
// family page /home/<lesson>/. Sections are matched by position against the English headings, so
// a translation's translated heading works too.
import { HOME_STEP } from './steps';
import { splitSections } from './slides';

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
