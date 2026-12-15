// "If it happens to you" (cyber spec CY-11): each Cyber topic's own "If it already happened"
// section, gathered on one help page. The words come from the reviewed topics, so the help page
// never says anything the topics don't; sections are found by position against the English
// headings, so a translation's translated heading works too.
import { splitSections } from '../lessons/slides';
import { CYBER_SECTIONS } from './schema';

export const HELP_SECTION = 'If it already happened';

/** The English `##` headings of a topic's Markdown body, in order. */
export const headingsOf = (body: string): string[] =>
  [...body.matchAll(/^##\s+(.+?)\s*$/gm)].map((h) => (h[1] ?? '').trim());

/**
 * A topic's "If it already happened" section from its rendered HTML: the heading in the shown
 * language and the HTML, or null when the topic has none. `headings` are the English headings.
 */
export function helpSection(
  html: string,
  headings: readonly string[]
): { heading: string; html: string } | null {
  const at = headings.indexOf(HELP_SECTION);
  if (at < 0) return null;
  return splitSections(html)[at] ?? null;
}

// The help section is one of the Lookout Check sections every Cyber topic has (CY-1).
if (!(CYBER_SECTIONS as readonly string[]).includes(HELP_SECTION)) {
  throw new Error('Cyber help: the "If it already happened" section is not a Cyber section');
}
