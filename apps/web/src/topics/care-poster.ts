// The Board care classroom poster (board-care spec BC-4): the topic's numbered rules, each its bold
// first words ("1. **Static.** Your body can…" gives "Static"), from "## How it works" in the
// topic's own language, so the poster follows the reviewed topic and its translations.
export const CARE_TOPIC = 'look-after-your-board';

/** The rules' short names, in order, from the first section with numbered rules (its heading may
 * be translated); empty when there are none. */
export function careRules(body: string): string[] {
  for (const section of body.split(/^## /m)) {
    const rules = [...section.matchAll(/^\d+\.\s+\*\*(.+?)\*\*/gm)].map((m) =>
      (m[1] ?? '').trim().replace(/[.:]$/, '')
    );
    if (rules.length > 0) return rules;
  }
  return [];
}
