// Content → Guides (guides spec GD-2, GD-a2): the how-to guides inside the tools
// (content/guides/<tool>/<file>.json), reviewed and published like lab circuits. A guide's id here
// is "<tool>-<file>" (e.g. "lab-add-part"): the tool is one word, so the first hyphen splits it.
// A decision changes only the file's "status" and "reviewed_by" lines (ADR-0012 condition 2); a
// guide has no build test (the site's build checks every control it names). Its words are keys in
// content/i18n, so they are translated with the language's other words; the review page shows
// them in each language and flags the ones still in English.
import { onlyCircuitStatusChanged, withCircuitStatus } from './circuits';
import type { ContentKind, Item } from './kinds';

export const GUIDES_FOLDER = 'content/guides';

/** Where each tool is on the site, to try its guides on the drafts preview. */
export const GUIDE_TOOL_PAGES: Record<string, string> = {
  lab: '/electronics/lab/',
  sim: '/code/',
  code: '/code/',
  tryit: '/machines/crank/',
  class: '/account/',
  event: '/competitions/',
  junior: '/junior/code/',
  // The Junior lessons' picture guide in the lab, tried on the lab page (GD-b3b).
  labjunior: '/electronics/lab/?junior',
  // The back office's own guides are on its How do I…? page, not the drafts preview (GD-d4c).
  admin: '/help/'
};

/** "lab-add-part" → { tool: "lab", file: "add-part" }; null when it isn't a guide id. */
export function splitGuideId(id: string): { tool: string; file: string } | null {
  const m = /^([a-z]+)-([a-z]+(?:-[a-z]+)*)$/.exec(id);
  return m?.[1] && m[2] ? { tool: m[1], file: m[2] } : null;
}

export const guidePath = (id: string): string => {
  const g = splitGuideId(id);
  if (!g) throw new Error(`"${id}" is not a guide id ("<tool>-<file>")`);
  return `${GUIDES_FOLDER}/${g.tool}/${g.file}.json`;
};

/** One word key of a guide and where it shows. */
export interface GuideWord {
  key: string;
  /** "Title", "Step 1: tray", "Hint: board" */
  where: string;
}

export interface GuideSummary extends Item {
  tool: string;
  kind: 'tour' | 'task';
  stage: number;
  /** What the tool reports to end the task, e.g. "wire"; empty when it ends on Done. */
  doneWhen: string;
  steps: number;
  /** Every word key, in the order the learner meets them. */
  words: GuideWord[];
}

export function summariseGuide(
  id: string,
  text: string,
  english: Readonly<Record<string, string>> = {}
): GuideSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const steps = (Array.isArray(spec['steps']) ? spec['steps'] : []) as {
    control?: unknown;
    say?: unknown;
  }[];
  const hint = (spec['hint'] ?? null) as { at?: unknown; say?: unknown } | null;
  const title = String(spec['title'] ?? '');
  const words: GuideWord[] = [
    { key: title, where: 'Title' },
    ...steps.map((s, i) => ({
      key: String(s.say),
      where: `Step ${String(i + 1)}: ${String(s.control)}`
    })),
    ...(hint ? [{ key: String(hint.say), where: `Hint: ${String(hint.at)}` }] : [])
  ];
  return {
    id,
    title: english[title] ?? id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // No build test: "n/a" keeps that decision off the page.
    buildTestedBy: 'n/a',
    tool: splitGuideId(id)?.tool ?? '',
    kind: spec['kind'] === 'tour' ? 'tour' : 'task',
    stage: typeof spec['stage'] === 'number' ? spec['stage'] : 1,
    doneWhen: typeof spec['done_when'] === 'string' ? spec['done_when'] : '',
    steps: steps.length,
    words
  };
}

/** A guide's words in one language: each word's text, or null when it is still in English. */
export interface GuideLanguage {
  code: string;
  name: string;
  words: { key: string; where: string; text: string | null }[];
  /** How many of the guide's words have no translation yet (learners see them in English). */
  missing: number;
}

export function guideLanguages(
  guide: Pick<GuideSummary, 'words'>,
  languages: { code: string; name: string; words: Readonly<Record<string, unknown>> }[]
): GuideLanguage[] {
  return languages.map((l) => {
    const words = guide.words.map((w) => {
      const t = l.words[w.key];
      return { ...w, text: typeof t === 'string' && t.trim() !== '' ? t : null };
    });
    return {
      code: l.code,
      name: l.name,
      words,
      missing: words.filter((w) => w.text === null).length
    };
  });
}

export const GUIDE_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'controls_right',
    label:
      'Tried on the drafts preview: every step points at the right control, and a task ends where it should'
  },
  {
    key: 'plain_words',
    label:
      'The words are plain and short (at most 25 a step, 15 for a hint), right for a Grade 4 learner'
  },
  {
    key: 'stage_right',
    label: 'The stage fits: a learner at that stage can see every control the guide points at'
  },
  {
    key: 'child_safe',
    label:
      'Nothing unsafe is shown or suggested to children; safety notes stay on the lesson, not in the guide'
  }
];

/** Guides, with their titles in English when the English words are given. */
export function makeGuideKind(
  english: Readonly<Record<string, string>> = {}
): ContentKind<GuideSummary> {
  return {
    type: 'guide',
    noun: 'guide',
    path: guidePath,
    list: { folder: GUIDES_FOLDER, entries: 'nested-json-files' },
    summarise: (id, text) => summariseGuide(id, text, english),
    withStatus: withCircuitStatus,
    onlyStatusChanged: onlyCircuitStatusChanged,
    after: (_g, decision, name) => {
      switch (decision) {
        case 'sent_for_review':
          return { status: 'in_review' };
        case 'approved':
          return { reviewedBy: name, status: 'published' };
        case 'changes_requested':
        case 'unpublished':
          return { status: 'draft', reviewedBy: null };
        case 'build_tested':
          return {};
      }
    },
    checklist: GUIDE_CHECKLIST
  };
}

export const GUIDE = makeGuideKind();
