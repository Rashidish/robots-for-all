// The printable cheat sheet of a tool's guides (guides spec GD-9): one A4 page for classrooms
// without devices. A wordless picture of the tool's screen, its controls as boxes with numbered
// callouts, then each live guide as numbered steps, every step naming its control's number. The
// words come from content/i18n; the picture has numbers only. Pure, so it is tested without a
// browser; the page is /guides/<tool>/print/.
import type { PageGuide } from '../../../../packages/ui/src/guide';

/** A control on the tool's picture: its `data-guide` id, where it sits and its name's word key. */
export interface SheetControl {
  id: string;
  /** x, y, width, height in the picture's own units. */
  box: [number, number, number, number];
  name: string;
}

export interface SheetLayout {
  /** The tool's name (a word key) and where it is on the site. */
  name: string;
  href: string;
  width: number;
  height: number;
  /** In reading order (top to bottom, left to right): the order of the numbers. */
  controls: SheetControl[];
}

/**
 * Each tool's picture: a phone screen, its controls where the tool puts them on a small phone
 * (GD-1's `data-guide` ids). A control a guide names must be here (checked by a test), so a new
 * control in a guide needs its place on the sheet.
 */
export const SHEET_LAYOUTS: Record<string, SheetLayout> = {
  lab: {
    name: 'lab_title',
    href: '/electronics/lab/',
    width: 120,
    height: 200,
    controls: [
      { id: 'help', box: [88, 8, 24, 10], name: 'guide_sheet_control_help' },
      { id: 'tray', box: [8, 22, 104, 14], name: 'guide_sheet_control_tray' },
      { id: 'wire', box: [94, 25, 15, 8], name: 'guide_sheet_control_wire' },
      { id: 'library', box: [8, 40, 40, 10], name: 'guide_sheet_control_library' },
      { id: 'status', box: [8, 54, 104, 10], name: 'guide_sheet_control_status' },
      { id: 'views', box: [8, 68, 72, 10], name: 'guide_sheet_control_views' },
      { id: 'snapshot', box: [86, 68, 26, 10], name: 'guide_sheet_control_snapshot' },
      { id: 'board', box: [8, 82, 104, 58], name: 'guide_sheet_control_board' },
      { id: 'run', box: [8, 144, 104, 16], name: 'guide_sheet_control_run' },
      { id: 'serial', box: [8, 164, 104, 14], name: 'guide_sheet_control_serial' },
      { id: 'snapshots', box: [8, 182, 104, 12], name: 'guide_sheet_control_snapshots' }
    ]
  }
};

export interface Callout {
  n: number;
  id: string;
  name: string;
  box: [number, number, number, number];
}

export interface CheatSheet {
  /** Every control on the picture; `n` is null when no guide on the sheet names it. */
  controls: (SheetControl & { n: number | null })[];
  /** The numbered controls, for the key under the picture. */
  callouts: Callout[];
  guides: { id: string; title: string; steps: { n: number | null; say: string }[] }[];
}

/**
 * The sheet for a tool's live guides: the tour first, then the tasks in the order the tool lists
 * them. Only controls the guides name get a number, numbered in reading order, so the picture's
 * numbers run 1, 2, 3… with none missing. `say` turns a control's name key into words.
 */
export function cheatSheet(
  layout: SheetLayout,
  guides: readonly PageGuide[],
  say: (key: string) => string
): CheatSheet {
  const ordered = [
    ...guides.filter((g) => g.kind === 'tour'),
    ...guides.filter((g) => g.kind !== 'tour')
  ];
  const named = new Set(ordered.flatMap((g) => g.steps.map((s) => s.control)));
  const numbers = new Map<string, number>();
  for (const c of layout.controls) if (named.has(c.id)) numbers.set(c.id, numbers.size + 1);
  const controls = layout.controls.map((c) => ({ ...c, n: numbers.get(c.id) ?? null }));
  return {
    controls,
    callouts: controls.flatMap((c) =>
      c.n === null ? [] : [{ n: c.n, id: c.id, name: say(c.name), box: c.box }]
    ),
    guides: ordered.map((g) => ({
      id: g.id,
      title: g.title,
      steps: g.steps.map((s) => ({ n: numbers.get(s.control) ?? null, say: s.say }))
    }))
  };
}

/** Where a callout's number sits on its control: inside the top-left, or mid-height if short. */
export const calloutAt = (box: readonly [number, number, number, number]): [number, number] => [
  box[0] + 6,
  box[1] + Math.min(box[3] / 2, 6)
];

/** Controls the guides name that the tool's picture lacks (for the test that keeps them in step). */
export const missingControls = (layout: SheetLayout, controls: Iterable<string>): string[] => {
  const have = new Set(layout.controls.map((c) => c.id));
  return [...new Set(controls)].filter((c) => !have.has(c)).sort();
};

/** Where a tool's cheat sheet is (before the page's language is added). */
export const sheetPath = (tool: string): string => `/guides/${tool}/print/`;
