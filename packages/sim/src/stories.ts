// Junior stories (spec docs/specs/junior-stories.md S-1, S-2, S-7): characters act out a story on a
// scene, each with its own row of picture cards, all rows playing at the same time. This file is the
// engine (no pictures, no sound): it turns the cast and their rows into a timeline, one tick per
// card, that the page animates and that Retell (step 2) checks against a picture strip.

/** The stage is a grid of 8 × 5 squares, drawn on a 320 × 200 scene. */
export const STAGE = { cols: 8, rows: 5, cell: 40 } as const;

export const SCENES = ['bush', 'garden', 'city', 'neighbourhood', 'classroom', 'village'] as const;
export type SceneId = (typeof SCENES)[number];

export const CHARACTERS = [
  'rhino',
  'bird',
  'bee',
  'girl',
  'boy',
  'dog',
  'mouse',
  'robot',
  'stranger',
  'teacher',
  'tortoise',
  'hare'
] as const;
export type CharacterId = (typeof CHARACTERS)[number];

/** The six cartoon voices (spec §5); step 4 records with them, until then each is a sound. */
export const VOICES = ['giant', 'mouse', 'robot', 'bee', 'boy', 'girl'] as const;
export type Voice = (typeof VOICES)[number];

/** Cards (S-2). Moves go one square in a direction, as Junior's arrows do in Grades R–1. */
export const CARDS = [
  'north',
  'east',
  'south',
  'west',
  'jump',
  'grow',
  'shrink',
  'hide',
  'show',
  'wait',
  'sound',
  'speak'
] as const;
export type Card = (typeof CARDS)[number];

/** A card in a row; `times` (2–5) is the repeat number under it. */
export interface RowCard {
  card: Card;
  times?: number;
}

/** A character on the stage: who, how they look, where they start, and their cards. */
export interface Actor {
  character: CharacterId;
  /** People only: index into the skin colours and hair styles (chosen by the child). */
  skin?: number;
  hair?: number;
  at: [number, number];
  row: RowCard[];
  /** A recorded line (step 4): its id on this phone and the cartoon voice it was kept in. */
  line?: { id: string; voice: Voice };
}

export interface Story {
  scene: SceneId;
  cast: Actor[];
}

export const MAX_CAST = 4;
export const MAX_ROW = 20;
export const SKINS = 4;
export const HAIRS = 3;

export interface ActorState {
  at: [number, number];
  /** -1 small, 0 as drawn, 1 big. */
  size: -1 | 0 | 1;
  visible: boolean;
  /** The card being acted out in this tick, if any. */
  acting: Card | null;
  /** The index in the row of that card, to light it up. */
  card: number | null;
}

/** One moment of the story: every actor's state. Tick 0 is the start. */
export type Tick = ActorState[];

const STEP: Partial<Record<Card, [number, number]>> = {
  north: [0, -1],
  east: [1, 0],
  south: [0, 1],
  west: [-1, 0]
};

/** The cards one by one, repeats unrolled, each with the index of the card it came from. */
export function unroll(row: readonly RowCard[]): { card: Card; from: number }[] {
  return row.flatMap((c, from) =>
    Array.from({ length: Math.max(1, Math.min(5, c.times ?? 1)) }, () => ({ card: c.card, from }))
  );
}

/** The whole story as ticks. Rows play together; a row that ends first leaves its actor still. */
export function timeline(story: Story): Tick[] {
  const rows = story.cast.map((a) => unroll(a.row));
  const length = Math.max(0, ...rows.map((r) => r.length));
  let now: Tick = story.cast.map((a) => ({
    at: [a.at[0], a.at[1]],
    size: 0,
    visible: true,
    acting: null,
    card: null
  }));
  const ticks: Tick[] = [now];
  for (let i = 0; i < length; i++) {
    now = now.map((s, k) => {
      const step = rows[k]?.[i];
      if (!step) return { ...s, acting: null, card: null };
      const next: ActorState = { ...s, acting: step.card, card: step.from };
      const move = STEP[step.card];
      if (move) {
        // The edge of the stage stops a character, as it stops the robot in Junior.
        next.at = [
          Math.min(STAGE.cols - 1, Math.max(0, s.at[0] + move[0])),
          Math.min(STAGE.rows - 1, Math.max(0, s.at[1] + move[1]))
        ];
      }
      if (step.card === 'grow') next.size = Math.min(1, s.size + 1) as ActorState['size'];
      if (step.card === 'shrink') next.size = Math.max(-1, s.size - 1) as ActorState['size'];
      if (step.card === 'hide') next.visible = false;
      if (step.card === 'show') next.visible = true;
      return next;
    });
    ticks.push(now);
  }
  return ticks;
}

/** What is wrong with a story (a saved one, or a Retell story's start); empty when it is fine. */
export function storyProblems(value: unknown): string[] {
  const problems: string[] = [];
  const s = value as Partial<Story> | null;
  if (!s || typeof s !== 'object') return ['not a story'];
  if (!SCENES.includes(s.scene as SceneId)) problems.push(`unknown scene "${String(s.scene)}"`);
  if (!Array.isArray(s.cast)) return [...problems, 'cast: missing'];
  if (s.cast.length > MAX_CAST) problems.push(`cast: at most ${MAX_CAST} characters`);
  s.cast.forEach((a, i) => {
    const where = `cast ${i + 1}`;
    if (!CHARACTERS.includes(a?.character)) {
      problems.push(`${where}: unknown character "${String(a?.character)}"`);
    }
    const [c, r] = Array.isArray(a?.at) ? a.at : [];
    if (
      !Number.isInteger(c) ||
      !Number.isInteger(r) ||
      (c as number) < 0 ||
      (c as number) >= STAGE.cols ||
      (r as number) < 0 ||
      (r as number) >= STAGE.rows
    ) {
      problems.push(`${where}: "at" must be a square on the ${STAGE.cols} × ${STAGE.rows} stage`);
    }
    for (const [key, max] of [
      ['skin', SKINS],
      ['hair', HAIRS]
    ] as const) {
      const v = a?.[key];
      if (v !== undefined && (!Number.isInteger(v) || v < 0 || v >= max)) {
        problems.push(`${where}: ${key} must be 0–${max - 1}`);
      }
    }
    if (
      a?.line !== undefined &&
      (typeof a.line?.id !== 'string' ||
        !/^[a-z0-9]{1,40}$/.test(a.line.id) ||
        !VOICES.includes(a.line.voice))
    ) {
      problems.push(`${where}: line must have an id and one of the six voices`);
    }
    if (!Array.isArray(a?.row)) {
      problems.push(`${where}: row missing`);
      return;
    }
    if (a.row.length > MAX_ROW) problems.push(`${where}: at most ${MAX_ROW} cards`);
    a.row.forEach((rc, j) => {
      if (!CARDS.includes(rc?.card)) {
        problems.push(`${where}, card ${j + 1}: unknown card "${String(rc?.card)}"`);
      }
      if (
        rc?.times !== undefined &&
        (!Number.isInteger(rc.times) || rc.times < 2 || rc.times > 5)
      ) {
        problems.push(`${where}, card ${j + 1}: a repeat is 2–5`);
      }
    });
  });
  return problems;
}

/** The first free start square for a new actor: down the left, then down the right. */
export function startSquare(cast: readonly Pick<Actor, 'at'>[]): [number, number] {
  const taken = new Set(cast.map((a) => `${a.at[0]},${a.at[1]}`));
  for (const c of [1, STAGE.cols - 2, 3, STAGE.cols - 4]) {
    for (const r of [3, 2, 4, 1]) if (!taken.has(`${c},${r}`)) return [c, r];
  }
  return [0, 0];
}

// ---------------------------------------------------------------------------------------------
// Retell (spec S-3, step 2): a given story with a 3–4 picture strip. The child gives each
// character cards; the story passes when what happens follows the strip, in order.

/** Things on the stage that aren't characters; litter and seeds are picked up when reached. */
export const PROPS = ['ball', 'bin', 'litter', 'seed'] as const;
export type PropId = (typeof PROPS)[number];
export const COLLECTED: readonly PropId[] = ['litter', 'seed'];

/** One picture in the strip: a character reaches a square (or a named place), or plays a card. */
export interface StripStep {
  who: number;
  reach?: [number, number];
  place?: string;
  card?: Card;
}

export interface RetellStory {
  id: string;
  /** Scenes it can be told in; the first is the usual one (story 3 has three). */
  scenes: SceneId[];
  grades: number[];
  term: number;
  caps: string[];
  props: { prop: PropId; at: [number, number] }[];
  /** Who is in it and where they start; the child gives them cards. */
  cast: Omit<Actor, 'row'>[];
  strip: StripStep[];
  /** A way to tell it with the fewest cards (checked at build), and that number. */
  solution: RowCard[][];
  best: number;
}

/** Named squares on a scene, such as the bus stop, so a strip can say "to the bus stop". */
export type Places = Partial<Record<string, [number, number]>>;

const same = (a: readonly number[] | undefined, b: readonly number[] | undefined) =>
  !!a && !!b && a[0] === b[0] && a[1] === b[1];

/**
 * How far the story got along the strip: steps are met in order, each at the same moment as the
 * one before or later. A "reach" step also counts when the character ends there.
 */
export function stripMet(ticks: readonly Tick[], strip: readonly StripStep[], places: Places) {
  let met = 0;
  for (const tick of ticks) {
    while (met < strip.length) {
      const step = strip[met] as StripStep;
      const s = tick[step.who];
      const target = step.reach ?? (step.place ? places[step.place] : undefined);
      const ok = target ? same(s?.at, target) : s?.acting === step.card;
      if (!ok) break;
      met++;
    }
  }
  return met;
}

/** How many strip pictures had been met by each tick, so the stage's flags turn green as it plays. */
export const stripMetBy = (ticks: readonly Tick[], strip: readonly StripStep[], places: Places) =>
  ticks.map((_, i) => stripMet(ticks.slice(0, i + 1), strip, places));

/** A numbered flag on the stage (spec S-11): where a strip picture says a character must go. */
export interface Flag {
  /** The strip picture's number, from 1. */
  n: number;
  who: number;
  at: [number, number];
  place?: string;
}

/** The flags for a strip in a scene: one for each `reach` or `place` picture. */
export function stripFlags(strip: readonly StripStep[], places: Places): Flag[] {
  return strip.flatMap((step, i) => {
    const at = step.reach ?? (step.place ? places[step.place] : undefined);
    if (!at) return [];
    return [{ n: i + 1, who: step.who, at, ...(step.place ? { place: step.place } : {}) }];
  });
}

/** Cards in the rows (a repeat number is part of its card). */
export const cardCount = (rows: readonly (readonly RowCard[])[]) =>
  rows.reduce((n, r) => n + r.length, 0);

/** Plays a Retell story with these rows: how many strip steps were met, and stars (2 at best). */
export function retell(story: RetellStory, scene: SceneId, rows: RowCard[][], places: Places) {
  const ticks = timeline({
    scene,
    cast: story.cast.map((a, k) => ({ ...a, row: rows[k] ?? [] }))
  });
  const met = stripMet(ticks, story.strip, places);
  const done = met === story.strip.length;
  return { ticks, met, done, stars: done ? (cardCount(rows) <= story.best ? 2 : 1) : 0 };
}

/** Squares where a picked-up prop has gone by each tick (litter and seeds). */
export function propsGone(
  story: Pick<RetellStory, 'props'>,
  ticks: readonly Tick[]
): Set<number>[] {
  const gone = new Set<number>();
  return ticks.map((tick) => {
    story.props.forEach((p, i) => {
      if (COLLECTED.includes(p.prop) && tick.some((s) => s.visible && same(s.at, p.at)))
        gone.add(i);
    });
    return new Set(gone);
  });
}

/** What is wrong with a Retell story file; `places` are each scene's named squares. */
export function retellProblems(
  value: unknown,
  id: string,
  places: Partial<Record<SceneId, Places>>,
  caps: (codes: readonly string[], grades: readonly number[]) => string[]
): string[] {
  const s = value as Partial<RetellStory> | null;
  if (!s || typeof s !== 'object') return [`${id}: not a story`];
  const p: string[] = [];
  const at = (where: string, v: unknown) => {
    const [c, r] = Array.isArray(v) ? (v as number[]) : [];
    if (
      !Number.isInteger(c) ||
      !Number.isInteger(r) ||
      (c as number) < 0 ||
      (c as number) >= STAGE.cols ||
      (r as number) < 0 ||
      (r as number) >= STAGE.rows
    )
      p.push(`${id}: ${where} must be a square on the ${STAGE.cols} × ${STAGE.rows} stage`);
  };
  if (s.id !== id) p.push(`${id}: "id" must be "${id}"`);
  if (!Array.isArray(s.scenes) || s.scenes.length === 0) {
    return [...p, `${id}: "scenes" must list at least one scene`];
  }
  if (!Array.isArray(s.grades) || s.grades.some((g) => !Number.isInteger(g) || g < 0 || g > 2)) {
    p.push(`${id}: "grades" must be 0 (Grade R) to 2`);
  }
  if (!Number.isInteger(s.term) || (s.term as number) < 1 || (s.term as number) > 4) {
    p.push(`${id}: "term" must be 1–4`);
  }
  if (!Array.isArray(s.caps) || s.caps.length === 0) p.push(`${id}: "caps" must list codes`);
  else for (const c of caps(s.caps, s.grades ?? [])) p.push(`${id}: ${c}`);
  const cast = Array.isArray(s.cast) ? s.cast : [];
  for (const scene of s.scenes) {
    for (const q of storyProblems({ scene, cast: cast.map((a) => ({ ...a, row: [] })) })) {
      p.push(`${id}: ${q}`);
    }
  }
  if (cast.length === 0) p.push(`${id}: "cast" must have someone in it`);
  (Array.isArray(s.props) ? s.props : []).forEach((q, i) => {
    if (!PROPS.includes(q?.prop)) p.push(`${id}: prop ${i + 1} must be one of ${PROPS.join(', ')}`);
    at(`prop ${i + 1}`, q?.at);
  });
  const strip = Array.isArray(s.strip) ? s.strip : [];
  if (strip.length < 3 || strip.length > 4) p.push(`${id}: the strip has 3–4 pictures`);
  strip.forEach((step, i) => {
    const where = `strip picture ${i + 1}`;
    if (!Number.isInteger(step?.who) || step.who < 0 || step.who >= cast.length) {
      p.push(`${id}: ${where}: "who" must be a cast number from 0`);
    }
    const kinds = [step?.reach, step?.place, step?.card].filter((v) => v !== undefined);
    if (kinds.length !== 1) p.push(`${id}: ${where}: give one of reach, place or card`);
    if (step?.reach !== undefined) at(where, step.reach);
    if (step?.card !== undefined && !CARDS.includes(step.card)) {
      p.push(`${id}: ${where}: unknown card "${String(step.card)}"`);
    }
    if (step?.place !== undefined) {
      for (const scene of s.scenes ?? []) {
        if (!places[scene]?.[step.place]) {
          p.push(`${id}: ${where}: scene "${scene}" has no place "${step.place}"`);
        }
      }
    }
  });
  // A flag never covers a start square, so every flag shows before ▶ (S-11).
  if (p.length === 0) {
    for (const scene of s.scenes) {
      for (const f of stripFlags(strip, places[scene] ?? {})) {
        if (cast.some((a) => same(a.at, f.at))) {
          p.push(`${id}: strip picture ${f.n}: its flag in "${scene}" is on a start square`);
        }
      }
    }
  }
  // The given solution must tell the story in every scene, with exactly "best" cards: a story
  // that can't be told, or a wrong "best", fails the build (as Junior's missions do).
  const solution = Array.isArray(s.solution) ? s.solution : [];
  if (solution.length !== cast.length) p.push(`${id}: "solution" needs a row for each character`);
  else if (p.length === 0) {
    for (const scene of s.scenes) {
      const r = retell(s as RetellStory, scene, solution, places[scene] ?? {});
      if (!r.done)
        p.push(
          `${id}: the solution doesn't tell the story in "${scene}" (${r.met} of ${strip.length})`
        );
    }
    if (cardCount(solution) !== s.best) {
      p.push(
        `${id}: "best" is ${String(s.best)} but the solution uses ${cardCount(solution)} cards`
      );
    }
  }
  return p;
}
