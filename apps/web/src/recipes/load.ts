// Loads the robot recipes (robot-parts-next spec §4) at build time and checks them against the
// topics, lessons, maps and words that exist: a broken recipe fails the build. Returns the recipes
// visible in this build (published, or every one on the drafts preview).
import { getCollection } from 'astro:content';
import en from '../../../../content/i18n/en.json';
import { m } from '../i18n';
import { diagramWords } from '../lessons/diagram-words';
import { showDrafts } from '../lessons/load';
import { isVisible } from '../lessons/schema';
import { recipeJobKey, recipeKey, recipeProblems, recipeSchema, type Recipe } from './schema';

const jsonFiles = import.meta.glob<unknown>('../../../../content/recipes/*/recipe.json', {
  eager: true,
  import: 'default'
});
const svgFiles = import.meta.glob<string>('../../../../content/recipes/*/picture.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const mapFiles = import.meta.glob('../../../../content/electronics/maps/*/map.json');

const folderOf = (path: string) => path.split('/').at(-2) ?? '';

let loaded: Promise<Recipe[]> | undefined;

/** The recipes visible in this build, by phase then name; checked once per build. */
export function getRecipes(): Promise<Recipe[]> {
  loaded ??= load();
  return loaded;
}

async function load(): Promise<Recipe[]> {
  const [machines, electronics, lessons] = await Promise.all([
    getCollection('machines'),
    getCollection('electronics'),
    getCollection('lessons')
  ]);
  const known = {
    machines: new Set(machines.map((t) => t.id)),
    electronics: new Set(electronics.map((t) => t.id)),
    lessons: new Set(lessons.map((l) => l.id)),
    maps: new Set(Object.keys(mapFiles).map(folderOf)),
    words: new Set(Object.keys(en))
  };
  const problems: string[] = [];
  const out: Recipe[] = [];
  for (const [path, raw] of Object.entries(jsonFiles)) {
    const folder = folderOf(path);
    const svg = svgFiles[path.replace(/recipe\.json$/, 'picture.svg')];
    const found = recipeProblems(raw, { ...known, folder, svg });
    const words = svg === undefined ? [] : diagramWords(svg);
    if (words.length)
      found.push(`recipe "${folder}": picture.svg carries words: ${words.join(', ')}`);
    problems.push(...found);
    if (found.length === 0) out.push(recipeSchema.parse(raw));
  }
  if (problems.length > 0) throw new Error(`Recipe problems:\n- ${problems.join('\n- ')}`);
  return out
    .filter((r) => isVisible(r, showDrafts))
    .sort((a, b) => a.phase - b.phase || recipeName(a.id).localeCompare(recipeName(b.id)));
}

/** The recipe's picture (no words), ready to put inline: no extra request, works offline. */
export const recipePicture = (id: string): string =>
  (svgFiles[`../../../../content/recipes/${id}/picture.svg`] ?? '')
    .replace(/<\?xml[^>]*\?>\s*/, '')
    .trim();

const word = (key: string): string =>
  (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;

/** The recipe's words in the page's language. */
export const recipeName = (id: string): string => word(recipeKey(id, 'name'));
export const recipeAbout = (id: string): string => word(recipeKey(id, 'about'));
export const recipeAlt = (id: string): string => word(recipeKey(id, 'alt'));
export const recipeSwap = (id: string): string => word(recipeKey(id, 'swap'));
export const recipeJob = (id: string, topic: string): string => word(recipeJobKey(id, topic));
