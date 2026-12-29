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

/**
 * The lesson-only blocks filter (CE-6): the categories and block types a lesson's program uses,
 * read from its Blockly workspace JSON. Shadows (the number in "repeat 4") don't count.
 */
export interface Focus {
  categories: string[];
  types: string[];
}

export function lessonFocus(workspace: unknown, box: { contents: unknown[] }): Focus | null {
  const types = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
        if (key === 'shadow') continue;
        if (key === 'type' && typeof value === 'string' && value.startsWith('rfa_'))
          types.add(value);
        else walk(value);
      }
    }
  };
  walk(workspace);
  const where = categoryOfTypes(box);
  const categories = new Set<string>();
  for (const type of types) {
    const id = /^rfa_var_/.test(type) ? 'variables' : where.get(type);
    if (id) categories.add(id);
  }
  // Every program has its hats (on start, forever), from Basic: that alone isn't a lesson's focus.
  if (categories.size === 0) return null;
  return { categories: [...categories], types: [...types] };
}

/** Each block type's category id, the first one it is in (a few blocks are in two). */
function categoryOfTypes(box: { contents: unknown[] }): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (items: ToolboxNode[]) => {
    for (const item of items) {
      if (item.kind !== 'category') continue;
      const id = /rfaCategory-([a-z0-9_]+)/.exec(item.cssconfig?.row ?? '')?.[1];
      for (const c of item.contents ?? []) {
        const type = (c as { type?: string }).type;
        if (c.kind === 'block' && type && id && !out.has(type)) out.set(type, id);
      }
      walk((item.contents ?? []).filter((c) => c.kind === 'category'));
    }
  };
  walk(box.contents as ToolboxNode[]);
  return out;
}

/** A category's blocks for the drawer with the filter on: only the lesson's own block types. */
export function focusedContents(
  box: { contents: unknown[] },
  category: string,
  focus: Focus
): unknown[] | null {
  let found: ToolboxNode | null = null;
  const walk = (items: ToolboxNode[]) => {
    for (const item of items) {
      if (item.kind !== 'category') continue;
      if (new RegExp(`rfaCategory-${category}(\\s|$)`).test(item.cssconfig?.row ?? ''))
        found = item;
      else walk(item.contents ?? []);
    }
  };
  walk(box.contents as ToolboxNode[]);
  const node = found as ToolboxNode | null;
  if (!node?.contents || node.custom) return null;
  const blocks = node.contents.filter(
    (c) => c.kind === 'block' && focus.types.includes((c as { type?: string }).type ?? '')
  );
  return blocks.length ? blocks : null;
}

/** Steps of the send-to-micro:bit sheet (CE-10), each ticked off as it finishes. */
export type SendStep = 'plug' | 'connect' | 'sending' | 'done';
export const SEND_STEPS: readonly SendStep[] = ['plug', 'connect', 'sending', 'done'];

/** A failed send in plain words (CE-10): the key of the words for the error's code. */
export function sendErrorKey(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  const known: Record<string, string> = {
    'no-device-selected': 'code_send_err_none',
    'device-in-use': 'code_send_err_in_use',
    'device-disconnected': 'code_send_err_unplugged',
    timeout: 'code_send_err_timeout',
    'firmware-update-required': 'code_send_err_firmware',
    'not-connected': 'code_send_err_unplugged'
  };
  if (typeof code === 'string' && known[code]) return known[code];
  // The browser's own words when no device was chosen (before the library names it).
  if (error instanceof Error && /No device selected/i.test(error.message))
    return 'code_send_err_none';
  return 'code_send_err_other';
}

/**
 * The mission strip's goal (CE-3): the words keys to try, in order: the Nugget's goal, then the
 * robot world's challenge. With none found, the program's name stands in.
 */
export function missionGoals(from: { nugget?: string | null; world?: string | null }): string[] {
  const keys: string[] = [];
  if (from.nugget) keys.push(`nugget_${from.nugget.replace(/-/g, '_')}_goal`);
  if (from.world) keys.push(`world_${from.world.replace(/-/g, '_')}_challenge`);
  return keys;
}
