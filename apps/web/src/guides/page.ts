// A tool's guides for its page (guides spec GD-2, GD-3, GD-13), in the page's language: nothing
// when the Guides switch is off, so the tool shows no Help and works as before.
import { localHref, m } from '../i18n';
import { featureOn } from '../site';
import type { PageGuide } from '../../../../packages/ui/src/guide';
import { toolGuides } from './load';
import { SHEET_LAYOUTS, sheetPath } from './sheet';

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
  'guide_print'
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
  /** The tool's printable cheat sheet (GD-9), when it has one and a guide is live. */
  printHref: string | null;
}

/** A tool's live guides for its cheat sheet (GD-9): none when the Guides switch is off. */
export const sheetGuides = (tool: string): PageGuide[] =>
  featureOn('guides') ? toolGuides(tool, __RFA_SHOW_DRAFTS__, say) : [];

/** The cheat sheet's address in the page's language, or null when it would be empty (GD-9). */
export const sheetHref = (tool: string): string | null =>
  SHEET_LAYOUTS[tool] && sheetGuides(tool).length ? localHref(sheetPath(tool)) : null;

export function toolHelp(tool: string): ToolHelp {
  if (!featureOn('guides'))
    return { howTo: [], howToWords: {}, tour: false, hints: false, printHref: null };
  return {
    howTo: toolGuides(tool, __RFA_SHOW_DRAFTS__, say),
    howToWords: Object.fromEntries(UI.map((key) => [key, say(key)])),
    tour: featureOn('guides_tour'),
    hints: featureOn('guides_hints'),
    printHref: sheetHref(tool)
  };
}
