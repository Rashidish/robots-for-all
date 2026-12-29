// The code editor as a full-screen tool (code editor redesign CE-R1): the logic behind its sheets,
// the block drawer's category chips and the robot world panel's title, kept out of the Svelte
// component so it can be tested on its own.

/** A sheet closes when it is pulled down far enough, or flicked down quickly (CE-8, CE-9). */
export function swipeCloses(dy: number, ms: number, height: number): boolean {
  if (dy <= 0) return false;
  const far = dy > Math.min(120, height * 0.3);
  const flick = ms > 0 && dy > 40 && dy / ms > 0.6;
  return far || flick;
}

/** What can take the keyboard's focus inside a sheet, in order (focus is kept inside, CE-13). */
export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** The element Tab or Shift+Tab moves to, so focus wraps round inside an open sheet. */
export function wrapFocus<T>(items: readonly T[], current: T | null, back: boolean): T | null {
  if (!items.length) return null;
  const at = current === null ? -1 : items.indexOf(current);
  if (back) return at <= 0 ? (items[items.length - 1] ?? null) : null;
  return at === items.length - 1 || at === -1 ? (items[0] ?? null) : null;
}

/** One category chip in the drawer bar (CE-6): its id, its block colour and its words' key. */
export interface Chip {
  id: string;
  colour: string;
  label: string;
}

interface ToolboxNode {
  kind?: string;
  colour?: string;
  cssconfig?: { row?: string };
  contents?: ToolboxNode[];
  custom?: string;
}

/**
 * The chips, in the toolbox's order: every category with blocks of its own (or a custom one such
 * as Variables). A category that only holds others (Advanced) gives its children as chips.
 */
export function chipsFrom(box: { contents: unknown[] }): Chip[] {
  const out: Chip[] = [];
  const walk = (items: ToolboxNode[]) => {
    for (const item of items) {
      if (item.kind !== 'category') continue;
      const id = /rfaCategory-([a-z0-9_]+)/.exec(item.cssconfig?.row ?? '')?.[1];
      const children = (item.contents ?? []).filter((c) => c.kind === 'category');
      if (children.length) {
        walk(children);
        continue;
      }
      if (id) out.push({ id, colour: item.colour ?? '', label: `category_${id}` });
    }
  };
  walk(box.contents as ToolboxNode[]);
  return out;
}

/**
 * Every block of the toolbox under its category's name, for Show all in the block drawer: custom
 * categories (Variables, Extensions) are left out, as they have a chip of their own.
 */
export function showAllContents(
  box: { contents: unknown[] },
  name: (labelKey: string) => string
): unknown[] {
  const out: unknown[] = [];
  const walk = (items: ToolboxNode[]) => {
    for (const item of items) {
      if (item.kind !== 'category') continue;
      const id = /rfaCategory-([a-z0-9_]+)/.exec(item.cssconfig?.row ?? '')?.[1];
      const blocks = (item.contents ?? []).filter((c) => c.kind === 'block');
      if (blocks.length && id) out.push({ kind: 'label', text: name(`category_${id}`) }, ...blocks);
      walk((item.contents ?? []).filter((c) => c.kind === 'category'));
    }
  };
  walk(box.contents as ToolboxNode[]);
  return out;
}

/** How the last run went, for the robot world panel's title (CE-8). */
export type RunState = 'idle' | 'running' | 'works' | 'stopped' | 'blocked' | 'goal' | 'missed';

/** The key of the words that sum up the run, at the top of the robot world panel. */
export function resultTitle(state: RunState, allChecks: boolean): string {
  if (allChecks && state !== 'blocked' && state !== 'stopped') return 'code_result_checks';
  return `code_result_${state}`;
}

/** The next state after something the simulator reports: a goal beats a plain "it runs". */
export function nextRunState(
  now: RunState,
  event: { kind: 'start' } | { kind: 'runs'; ok: boolean } | { kind: 'goal'; done: boolean }
): RunState {
  if (event.kind === 'start') return 'running';
  if (event.kind === 'goal') return event.done ? 'goal' : 'missed';
  if (now === 'goal' || now === 'missed') return now;
  return event.ok ? 'works' : 'stopped';
}
