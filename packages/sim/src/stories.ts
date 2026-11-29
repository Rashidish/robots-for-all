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
