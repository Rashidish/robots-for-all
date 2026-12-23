// A tool's guides for its page (guides spec GD-2, GD-3, GD-13), in the page's language: nothing
// when the Guides switch is off, so the tool shows no Help and works as before. Read aloud
// (GD-6): the voice switch and the reviewed recordings of the guides' own words.
import { localHref, m, pageLang } from '../i18n';
import { featureOn } from '../site';
import type { PageGuide } from '../../../../packages/ui/src/guide';
import { toolGuides } from './load';
import { type GuideVoice, guidePhrases } from './read-aloud';
import { SHEET_LAYOUTS, sheetPath } from './sheet';
import { pageVoice } from '../voice/page-voice';

const UI = [
  'guide_help',
  'guide_help_title',
  'guide_tour_replay',
  'guide_how_do_i',
  'guide_next',
  'guide_back',
  'guide_skip',
  'guide_done',
  'guide_close',
  'guide_step',
  'guide_not_here',
  'guide_finished',
  'guide_hint',
  'guide_show_me',
  'guide_print',
  'guide_read_aloud',
  'guide_read_stop',
  'read_phone_voice',
  'read_voice_ai'
] as const;

export const say = (key: string): string => {
  const message = (
    m as unknown as Record<string, ((i: Record<string, string>) => string) | undefined>
  )[key];
  return message ? message({ n: '{n}', m: '{m}' }) : key;
};

export interface ToolHelp {
  howTo: PageGuide[];
  howToWords: Record<string, string>;
  tour: boolean;
  /** The ? hints on the tool's panels (GD-5, switch guides_hints). */
  hints: boolean;
  /** Anonymous counts of guides opened, finished and skipped (GD-12, switch guides_counts). */
  counts: boolean;
  /** The tool's printable cheat sheet (GD-9), when it has one and a guide is live. */
  printHref: string | null;
  /** Read aloud (GD-6, VO-8): null when the voice module is off on this site. */
  voice: GuideVoice | null;
}

/** A tool's live guides for its cheat sheet (GD-9): none when the Guides switch is off. */
export const sheetGuides = (tool: string): PageGuide[] =>
  featureOn('guides') ? toolGuides(tool, __RFA_SHOW_DRAFTS__, say) : [];

/** The cheat sheet's address in the page's language, or null when it would be empty (GD-9). */
export const sheetHref = (tool: string): string | null =>
  SHEET_LAYOUTS[tool] && sheetGuides(tool).length ? localHref(sheetPath(tool)) : null;

export function toolHelp(tool: string): ToolHelp {
  if (!featureOn('guides'))
    return {
      howTo: [],
      howToWords: {},
      tour: false,
      hints: false,
      counts: false,
      voice: null,
      printHref: null
    };
  const howTo = toolGuides(tool, __RFA_SHOW_DRAFTS__, say);
  const lang = pageLang();
  const page = pageVoice(lang);
  // Only the recordings of words a guide can say travel with the page.
  const texts = [
    say('guide_finished'),
    ...howTo.flatMap((g) => [...g.steps.map((s) => s.say), ...(g.hint ? [g.hint.say] : [])])
  ];
  return {
    howTo,
    howToWords: Object.fromEntries(UI.map((key) => [key, say(key)])),
    tour: featureOn('guides_tour'),
    hints: featureOn('guides_hints'),
    counts: featureOn('guides_counts'),
    printHref: sheetHref(tool),
    voice: page.on ? { on: true, lang, phrases: guidePhrases(page.phrases, texts) } : null
  };
}

/**
 * The lab's picture guide on a Junior lesson (guides GD-8, GD-b3b): the `labjunior` tour, its
 * two brand icons, and read aloud for its words (a Junior guide has no words on screen). Null
 * when the Guides switch is off or no tour is live.
 */
export function pictureHelp(icons: {
  point: string;
  next: string;
}): (PageGuide & { icons: typeof icons; next: string; voice: GuideVoice | null }) | null {
  if (!featureOn('guides')) return null;
  const tour = toolGuides('labjunior', __RFA_SHOW_DRAFTS__, say).find((g) => g.kind === 'tour');
  if (!tour) return null;
  const lang = pageLang();
  const page = pageVoice(lang);
  const texts = tour.steps.map((s) => s.say);
  return {
    ...tour,
    icons,
    next: say('junior_guide_next'),
    voice: page.on ? { on: true, lang, phrases: guidePhrases(page.phrases, texts) } : null
  };
}
