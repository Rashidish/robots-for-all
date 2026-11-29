// Junior stories content (spec docs/specs/junior-stories.md S-7): scenes and characters are JSON
// files of SVG shapes with no words, checked when the site is built.
import { capsProblems } from '../../../../packages/sim/src/junior';
import {
  CHARACTERS,
  PROPS,
  type RetellStory,
  retellProblems,
  SCENES,
  STAGE,
  type Voice,
  VOICES
} from '../../../../packages/sim/src/stories';
import storyOrder from '../../../../content/junior/stories/order.json';

export * from './story-looks';
import type { Character, Prop, Scene } from './story-looks';

const scenes = import.meta.glob<unknown>('../../../../content/junior/stories/scenes/*.json', {
  eager: true,
  import: 'default'
});
const characters = import.meta.glob<unknown>(
  '../../../../content/junior/stories/characters/*.json',
  { eager: true, import: 'default' }
);

const props = import.meta.glob<unknown>('../../../../content/junior/stories/props/*.json', {
  eager: true,
  import: 'default'
});
const retellFiles = import.meta.glob<unknown>('../../../../content/junior/stories/*.json', {
  eager: true,
  import: 'default'
});

const fileId = (path: string) =>
  path
    .split('/')
    .pop()
    ?.replace(/\.json$/, '') ?? path;

const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
const COLOUR = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

/** What is wrong with a scene or character file; empty when it is fine. */
export function shapeProblems(
  value: unknown,
  id: string,
  kind: 'scenes' | 'characters' | 'props'
): string[] {
  const where = `content/junior/stories/${kind}/${id}.json`;
  const v = value as Partial<Character> | null;
  const problems: string[] = [];
  if (!v || typeof v !== 'object') return [`${where}: not an object`];
  if (v.id !== id) problems.push(`${where}: "id" must be "${id}"`);
  const known: readonly string[] =
    kind === 'scenes' ? SCENES : kind === 'props' ? PROPS : CHARACTERS;
  if (!known.includes(id)) problems.push(`${where}: not one of ${known.join(', ')}`);
  if (kind === 'characters' && !VOICES.includes(v.voice as Voice)) {
    problems.push(`${where}: "voice" must be one of ${VOICES.join(', ')}`);
  }
  if (kind === 'scenes') {
    const places = (value as Scene).places ?? {};
    for (const [name, at] of Object.entries(places)) {
      const [c, r] = Array.isArray(at) ? at : [];
      const ok =
        /^[a-z]+(-[a-z]+)*$/.test(name) &&
        Number.isInteger(c) &&
        Number.isInteger(r) &&
        (c as number) >= 0 &&
        (c as number) < STAGE.cols &&
        (r as number) >= 0 &&
        (r as number) < STAGE.rows;
      if (!ok) problems.push(`${where}: place "${name}" must be a square on the stage`);
    }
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
const propFiles = all<Prop>(props);
const stories = new Map([...all<unknown>(retellFiles)].filter(([id]) => id !== 'order'));

export function storyContentProblems(): string[] {
  const problems: string[] = [];
  for (const [kind, files, ids] of [
    ['scenes', sceneFiles, SCENES],
    ['characters', characterFiles, CHARACTERS],
    ['props', propFiles, PROPS]
  ] as const) {
    for (const [id, v] of files) problems.push(...shapeProblems(v, id, kind));
    for (const id of ids) {
      if (!files.has(id)) problems.push(`content/junior/stories/${kind}/${id}.json: missing`);
    }
  }
  const places = Object.fromEntries([...sceneFiles].map(([id, s]) => [id, s.places ?? {}]));
  for (const [id, story] of stories) {
    for (const p of retellProblems(story, id, places, capsProblems)) {
      problems.push(`content/junior/stories/${p}`);
    }
    if (!storyOrder.stories.includes(id)) {
      problems.push(`content/junior/stories/order.json: add "${id}"`);
    }
  }
  for (const id of storyOrder.stories) {
    if (!stories.has(id)) problems.push(`content/junior/stories/order.json: "${id}" has no file`);
  }
  return problems;
}

/** The Retell stories in order (spec §4). */
export const retellStories = (): RetellStory[] =>
  storyOrder.stories.flatMap((id) => (stories.has(id) ? [stories.get(id) as RetellStory] : []));
export const storyProps = (): Prop[] =>
  PROPS.flatMap((id) => (propFiles.has(id) ? [propFiles.get(id) as Prop] : []));
/** The words key for a story's name: "rhino-water" → "stories_story_rhino_water". */
export const storyKey = (id: string): string => `stories_story_${id.replace(/-/g, '_')}`;

/** Scenes and characters in the spec's order. */
export const storyScenes = (): Scene[] =>
  SCENES.flatMap((id) => (sceneFiles.has(id) ? [sceneFiles.get(id) as Scene] : []));
export const storyCharacters = (): Character[] =>
  CHARACTERS.flatMap((id) => (characterFiles.has(id) ? [characterFiles.get(id) as Character] : []));
