// The Nugget builder (nuggets NG-7, NG-h1; migration 0544): a class's teacher or coach makes a
// Nugget from the simulator template (a world, one or two other maps, whether it must reach the
// world's goal, the short star's size, a title and Bona's tip). The class's learners find it on
// /nuggets/ at once and it opens in the editor with the same link a built Nugget has, so stars,
// tries and offline play work the same. Nobody outside the class sees it (NG-h2 adds our review).
import { unsafeSentence } from '../../../../packages/safety/src/check';
import { encodeChecks, type LessonCheck } from '../code/lesson-checks';
import { nuggetParam } from './progress';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** A world the builder offers: published (or any on the drafts preview), its challenge in words. */
export interface BuilderWorld {
  id: string;
  words: string;
  goal: boolean;
}

/** One of a class's own Nuggets, as my_class_nuggets and class_nuggets give it. */
export interface ClassNugget {
  id: string;
  world: string;
  maps: string[];
  needsGoal: boolean;
  short: number;
  title: string;
  tip: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WORLD = /^[a-z]+(-[a-z]+)*$/;
export const CLASS_NUGGETS_KEY = 'rfa-class-nuggets';
export const CLASS_NUGGET_PREFIX = 'cn-';
export const TITLE_MAX = 60;
export const TIP_MAX = 200;

/**
 * The Nugget id the phone keeps stars and tries under: cn- and the row's id in letters (a Nugget
 * id is letters and hyphens, NG-d1), so a class's Nugget never shares stars with a built one.
 */
export function classNuggetId(uuid: string): string {
  return (
    CLASS_NUGGET_PREFIX +
    uuid
      .replace(/-/g, '')
      .split('')
      .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
      .join('')
  );
}

export const isClassNugget = (id: string): boolean => id.startsWith(CLASS_NUGGET_PREFIX);

/** The rows from my_class_nuggets or class_nuggets, checked; anything odd is left out. */
export function readClassNuggets(rows: unknown): ClassNugget[] {
  const out: ClassNugget[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const row = r as Record<string, unknown> | null;
    if (!row || typeof row['id'] !== 'string' || !UUID.test(row['id'])) continue;
    const world = row['world'];
    const maps = row['maps'];
    if (typeof world !== 'string' || !WORLD.test(world)) continue;
    if (!Array.isArray(maps) || maps.length < 1 || maps.length > 2) continue;
    if (!maps.every((m) => typeof m === 'string' && WORLD.test(m) && m !== world)) continue;
    const short = Number(row['short']);
    if (!Number.isInteger(short) || short < 1 || short > 200) continue;
    const title = row['title'];
    const tip = row['tip'];
    if (typeof title !== 'string' || typeof tip !== 'string') continue;
    out.push({
      id: row['id'],
      world,
      maps: maps as string[],
      needsGoal: row['needs_goal'] !== false,
      short,
      title: title.slice(0, TITLE_MAX),
      tip: tip.slice(0, TIP_MAX)
    });
  }
  return out;
}

/** The checks the editor ticks: it runs, and (when asked) it reaches the world's goal. */
export const classNuggetChecks = (n: Pick<ClassNugget, 'needsGoal'>): LessonCheck[] =>
  n.needsGoal ? [{ check: 'runs' }, { check: 'goal' }] : [{ check: 'runs' }];

const EMPTY_PROGRAM = {
  version: 1,
  handlers: [
    { type: 'on_start', body: [] },
    { type: 'forever', body: [] }
  ]
};

/** The editor link that opens a class's Nugget, built like a built Nugget's (load.ts). */
export function classNuggetLink(n: ClassNugget): string {
  // The same file as code/files.ts toFile writes, without pulling the editor's program checks into
  // the Nuggets page.
  const file = {
    format: 'robot-for-all-program',
    version: 1,
    name: n.title.trim().slice(0, TITLE_MAX),
    program: EMPTY_PROGRAM
  };
  const text = `${JSON.stringify(file, null, 2)}\n`;
  const bytes = new TextEncoder().encode(text);
  const open = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const nugget = nuggetParam({
    id: classNuggetId(n.id),
    short: n.short,
    ticks: false,
    maps: n.maps
  });
  return `/code/#open=${open}&world=${n.world}&checks=${encodeChecks(classNuggetChecks(n))}&nugget=${nugget}`;
}

/** What is wrong with the builder's form, as message keys; empty when it can be saved. */
export function builderProblems(
  form: {
    world: string;
    maps: string[];
    needsGoal: boolean;
    short: number;
    title: string;
    tip: string;
  },
  worlds: readonly BuilderWorld[]
): string[] {
  const out: string[] = [];
  const world = worlds.find((w) => w.id === form.world);
  const maps = form.maps.filter((m) => m !== '');
  if (!world) out.push('nuggets_builder_need_world');
  if (
    maps.length < 1 ||
    maps.length > 2 ||
    new Set(maps).size !== maps.length ||
    maps.includes(form.world) ||
    !maps.every((m) => worlds.some((w) => w.id === m))
  )
    out.push('nuggets_builder_need_map');
  if (world && form.needsGoal && !world.goal) out.push('nuggets_builder_no_goal');
  if (!Number.isInteger(form.short) || form.short < 1 || form.short > 200)
    out.push('nuggets_builder_need_short');
  for (const [text, max, key] of [
    [form.title, TITLE_MAX, 'nuggets_builder_bad_title'],
    [form.tip, TIP_MAX, 'nuggets_builder_bad_tip']
  ] as const) {
    if (!wordsOk(text, max)) out.push(key);
    else if (unsafeSentence(text)) out.push('nuggets_builder_unsafe');
  }
  return [...new Set(out)];
}

/** The database's rule for the words a child reads (migration 0544), checked here first. */
export function wordsOk(text: string, max: number): boolean {
  const t = text.trim();
  if (t.length < 2 || t.length > max) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(text)) return false;
  if (/(https?:|www\.|[a-z0-9-]+\.(com|org|net|za|io|ly|me|app)\b)/i.test(text)) return false;
  if (/\S+@\S+/.test(text)) return false;
  return !/\d{7,}/.test(text.replace(/[\s()+-]/g, ''));
}

/** The learner's class Nuggets last fetched on this phone. */
export function keptClassNuggets(store: Store | null, learnerId: string): ClassNugget[] {
  try {
    const all = JSON.parse(store?.getItem(CLASS_NUGGETS_KEY) ?? '{}') as Record<string, unknown>;
    return readClassNuggets(
      (all[learnerId] as unknown[] | undefined)?.map((n) => {
        const c = n as ClassNugget;
        return { ...c, needs_goal: c.needsGoal };
      })
    );
  } catch {
    return [];
  }
}

/** Fetches the Nuggets of the learner's classes and keeps them; the kept ones when offline. */
export async function fetchClassNuggets(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch
): Promise<ClassNugget[]> {
  try {
    const res = await doFetch('/db/rest/v1/rpc/my_class_nuggets', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: '{}'
    });
    if (!res.ok) return keptClassNuggets(store, learnerId);
    const list = readClassNuggets(await res.json());
    try {
      const all = JSON.parse(store?.getItem(CLASS_NUGGETS_KEY) ?? '{}') as Record<string, unknown>;
      store?.setItem(CLASS_NUGGETS_KEY, JSON.stringify({ ...all, [learnerId]: list }));
    } catch {
      // Storage blocked: the list shows while the page is open.
    }
    return list;
  } catch {
    return keptClassNuggets(store, learnerId);
  }
}
