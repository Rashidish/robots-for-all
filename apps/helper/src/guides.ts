// The helper knows the guides (guides spec GD-10): a lesson with a tool on its page (the
// electronics lab) carries that tool's live How do I…? tasks in its /lessons/<id>.json, words
// only (each task's title and its steps' sentences, reviewed content, no personal data). The
// helper adds them to the question's context with a rule: when a task answers the question, give
// its steps briefly and end with the task's marker. The marker never reaches the page as text:
// the service takes it out and replies with the guide's id, so the page can offer *Show me*.
// Only ids from the lesson's own list are kept; any other marker is dropped.

export interface HelperGuide {
  /** The tool the guide belongs to, e.g. "lab". */
  tool: string;
  /** The guide's id within the tool (its file name), e.g. "connect-wire". */
  id: string;
  title: string;
  steps: string[];
}

/** Size limits: a lesson's guides stay a small part of the context, whatever the file says. */
export const GUIDE_LIMITS = { guides: 12, steps: 6, title: 100, step: 200 } as const;
const ID = /^[a-z]+(-[a-z]+)*$/;
const TOOLS: Record<string, string> = { lab: 'the electronics lab' };
const MARKER = /\[guide:\s*([^\]\s]*)\s*\]/gi;

export const GUIDES_RULE = `The page has {tool} on it, with the short How do I…? guides listed below. They show how to use the on-screen tool, step by step on its real buttons. When the question asks how to do something one of these guides shows, answer with that guide's steps in a few short sentences, then put the guide's marker on its own last line, exactly like this: [guide:connect-wire]. The page turns the marker into a "Show me" button. Use at most one marker, only with an id from this list, and only when that guide answers the question; never put anything else in square brackets. The guides are about the on-screen tool, not a real circuit: every safety rule above still comes first.`;

const clip = (text: string, max: number) =>
  text.replace(/\s+/g, ' ').trim().slice(0, max).replace(/[[\]]/g, '');

/** The lesson's guides, checked and cut to size (it came over the network, so it's checked). */
export function usableGuides(raw: unknown): HelperGuide[] {
  if (!Array.isArray(raw)) return [];
  const out: HelperGuide[] = [];
  for (const g of raw as unknown[]) {
    if (out.length >= GUIDE_LIMITS.guides) break;
    if (typeof g !== 'object' || g === null) continue;
    const { tool, id, title, steps } = g as Record<string, unknown>;
    if (typeof tool !== 'string' || !TOOLS[tool]) continue;
    if (typeof id !== 'string' || !ID.test(id) || out.some((o) => o.id === id)) continue;
    if (typeof title !== 'string' || !Array.isArray(steps)) continue;
    const words = steps
      .filter((s): s is string => typeof s === 'string' && s.trim() !== '')
      .slice(0, GUIDE_LIMITS.steps)
      .map((s) => clip(s, GUIDE_LIMITS.step));
    if (!words.length) continue;
    out.push({ tool, id, title: clip(title, GUIDE_LIMITS.title), steps: words });
  }
  return out;
}

/** The guides as context: the rule, then each task's id, title and numbered steps. */
export function guidesContext(guides: readonly HelperGuide[]): string {
  const first = guides[0];
  if (!first) return '';
  const tool = TOOLS[first.tool] ?? 'a tool';
  const list = guides
    .filter((g) => g.tool === first.tool)
    .map(
      (g) =>
        `- id ${g.id}: ${g.title}\n${g.steps.map((s, i) => `  ${String(i + 1)}. ${s}`).join('\n')}`
    )
    .join('\n');
  return `${GUIDES_RULE.replace('{tool}', tool)}\n\nGuides:\n${list}`;
}

/**
 * Takes the markers out of an answer: the first one naming a guide in the list becomes the
 * reply's guide; every marker (known or not) leaves the text.
 */
export function takeGuide(
  text: string,
  guides: readonly HelperGuide[]
): { text: string; guide: { tool: string; id: string } | null } {
  let guide: { tool: string; id: string } | null = null;
  const cleaned = text.replace(MARKER, (_, id: string) => {
    const known = guides.find((g) => g.id === id.toLowerCase());
    if (known && !guide) guide = { tool: known.tool, id: known.id };
    return '';
  });
  return {
    text: cleaned
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    guide
  };
}
