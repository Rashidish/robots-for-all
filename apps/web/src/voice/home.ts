// Voice VO-d2a (docs/specs/voice.md §4.4): what the Try at home page's Read to me reads, in order:
// the question for the parent (one page), then the lesson's `## Try at home` section (one page).
// Cyber's parent discussion prompts are these pages too (CY-10). A recording
// (`content/home/<lesson>/narration/<lang>.json`) is tied to the hash of this text (VO-5), so
// editing the question or a step sends it back to review and the phone's voice reads.

/** The `## ` sections of a lesson's Markdown body, each from its heading line to the next. */
export function markdownSections(body: string): string[] {
  const sections: string[][] = [];
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    if (/^##\s/.test(line)) sections.push([line]);
    else sections.at(-1)?.push(line);
  }
  return sections.map((s) => s.join('\n').trim());
}

/**
 * A lesson's Try at home section as Markdown (heading included), found by position against the
 * English headings `steps`, so a translation's translated heading works too; null when none.
 */
export function homeMarkdown(body: string, steps: readonly string[], home: string): string | null {
  const at = steps.indexOf(home);
  if (at < 0) return null;
  return markdownSections(body)[at] ?? null;
}

/** The words a Try at home recording reads: the question, then the section's Markdown. */
export const homeVoiceText = (question: string, section: string): string =>
  [question, section].join('\n\n');
