// Junior stories content (spec docs/specs/junior-stories.md S-7): scenes and characters are JSON
// files of SVG shapes with no words, checked when the site is built.
import {
  CHARACTERS,
  type CharacterId,
  SCENES,
  type SceneId,
  type Voice,
  VOICES
} from '../../../../packages/sim/src/stories';

export interface Shape {
  d: string;
  /** A colour, or "skin" / "hair" on a person, filled with the child's choice. */
  fill: string;
}
export interface Scene {
  id: SceneId;
  shapes: Shape[];
}
export interface Character {
  id: CharacterId;
  voice: Voice;
  /** People: the child chooses the skin colour and hair. */
  looks?: boolean;
  shapes: Shape[];
}

/** Skin colours and hair styles the child chooses from (spec §3); hair is drawn over the head. */
export const SKIN = ['#f1c7a0', '#c68a5e', '#8d5a3b', '#5a3825'];
export const HAIR_COLOUR = '#2b1d14';
export const HAIR = [
  'M14 8.5C14 4.5 16.5 2.5 20 2.5s6 2 6 6c-1.5-2-3.5-2.5-6-2.5s-4.5.5-6 2.5z',
  'M14 8.5C14 4.5 16.5 2.5 20 2.5s6 2 6 6c-1.5-2-3.5-2.5-6-2.5s-4.5.5-6 2.5zM12.5 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM27.5 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  'M13.5 9C13.5 4.5 16.5 2.5 20 2.5s6.5 2 6.5 6.5V17H24V9.5C22.5 7.7 20.5 7 20 7s-2.5.7-4 2.5V17h-2.5z'
];

const scenes = import.meta.glob<unknown>('../../../../content/junior/stories/scenes/*.json', {
  eager: true,
  import: 'default'
});
const characters = import.meta.glob<unknown>(
  '../../../../content/junior/stories/characters/*.json',
  { eager: true, import: 'default' }
);

const fileId = (path: string) =>
  path
    .split('/')
    .pop()
    ?.replace(/\.json$/, '') ?? path;

const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
const COLOUR = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

/** What is wrong with a scene or character file; empty when it is fine. */
export function shapeProblems(value: unknown, id: string, kind: 'scenes' | 'characters'): string[] {
  const where = `content/junior/stories/${kind}/${id}.json`;
  const v = value as Partial<Character> | null;
  const problems: string[] = [];
  if (!v || typeof v !== 'object') return [`${where}: not an object`];
  if (v.id !== id) problems.push(`${where}: "id" must be "${id}"`);
  const known: readonly string[] = kind === 'scenes' ? SCENES : CHARACTERS;
  if (!known.includes(id)) problems.push(`${where}: not one of ${known.join(', ')}`);
  if (kind === 'characters' && !VOICES.includes(v.voice as Voice)) {
    problems.push(`${where}: "voice" must be one of ${VOICES.join(', ')}`);
  }
  if (!Array.isArray(v.shapes) || v.shapes.length === 0 || v.shapes.length > 40) {
    return [...problems, `${where}: "shapes" must have 1–40 shapes`];
  }
  v.shapes.forEach((s, i) => {
    // Paths only: no text, no pictures from elsewhere (pictures carry no words, CLAUDE.md §6).
    if (typeof s?.d !== 'string' || !PATH.test(s.d)) {
      problems.push(`${where}: shape ${i + 1} must be a plain SVG path`);
    }
    const person = kind === 'characters' && v.looks === true;
    const fill = String(s?.fill);
    if (!COLOUR.test(fill) && !(person && (fill === 'skin' || fill === 'hair'))) {
      problems.push(`${where}: shape ${i + 1} fill must be a colour like #1c5fb8`);
    }
  });
  return problems;
}

const all = <T>(files: Record<string, unknown>) =>
  new Map(Object.entries(files).map(([path, v]) => [fileId(path), v as T]));
const sceneFiles = all<Scene>(scenes);
const characterFiles = all<Character>(characters);

export function storyContentProblems(): string[] {
  const problems: string[] = [];
  for (const [kind, files, ids] of [
    ['scenes', sceneFiles, SCENES],
    ['characters', characterFiles, CHARACTERS]
  ] as const) {
    for (const [id, v] of files) problems.push(...shapeProblems(v, id, kind));
    for (const id of ids) {
      if (!files.has(id)) problems.push(`content/junior/stories/${kind}/${id}.json: missing`);
    }
  }
  return problems;
}

/** Scenes and characters in the spec's order. */
export const storyScenes = (): Scene[] =>
  SCENES.flatMap((id) => (sceneFiles.has(id) ? [sceneFiles.get(id) as Scene] : []));
export const storyCharacters = (): Character[] =>
  CHARACTERS.flatMap((id) => (characterFiles.has(id) ? [characterFiles.get(id) as Character] : []));
