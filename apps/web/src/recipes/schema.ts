// Robot recipes (robot-parts-next spec §4): how Machines and Electronics parts combine into a
// working robot. One folder per recipe, content/recipes/<id>/: recipe.json (facts only) and
// picture.svg (no words, numbered callouts). The words (name, about, picture description, each
// part's job and the "change one part" question) are i18n keys in content/i18n, so they translate
// like the rest of the site. Pure checks: the build and the tests use the same ones.
import { z } from 'astro/zod';
import { capsGradeProblems, CAPS_CODE } from '../topics/schema';

/** Letters only, joined by "-": a recipe's words are keys like recipe_waving_rhino_name. */
export const RECIPE_ID = /^[a-z]+(-[a-z]+)*$/;

export const recipePartSchema = z
  .object({
    kind: z.enum(['machines', 'electronics']),
    /** The topic's id in content/<kind>/. */
    topic: z.string().regex(RECIPE_ID),
    /** Its numbered callout in picture.svg. */
    n: z.number().int().min(1).max(20),
    /** How many this robot needs, for the kit list (default 1). */
    qty: z.number().int().min(1).max(10).default(1)
  })
  .strict();

export const recipeSchema = z
  .object({
    id: z.string().regex(RECIPE_ID, 'recipe ids are lower-case words joined by "-", no numbers'),
    phase: z.number().int().min(1).max(3),
    grades: z.array(z.number().int().min(1).max(12)).min(1),
    caps: z
      .array(z.string().regex(CAPS_CODE, 'CAPS codes look like RS.4.1 (Grades 4–6) or R.3 (7–9)'))
      .default([]),
    parts: z.array(recipePartSchema).min(2),
    /** The lessons that build it, in order. */
    lessons: z.array(z.string().regex(/^p[1-3]-[a-z]+-\d{2}$/)).min(1),
    /** Electronics maps that show this robot (content/electronics/maps/<id>). */
    maps: z.array(z.string().regex(RECIPE_ID)).default([]),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type Recipe = z.infer<typeof recipeSchema>;
export type RecipePart = z.infer<typeof recipePartSchema>;

const under = (id: string) => id.replace(/-/g, '_');

/** The i18n key of one of a recipe's words. */
export const recipeKey = (id: string, word: 'name' | 'about' | 'alt' | 'swap'): string =>
  `recipe_${under(id)}_${word}`;

/** The i18n key of a part's job in this robot ("turns the motor's spin into a step"). */
export const recipeJobKey = (id: string, topic: string): string =>
  `recipe_${under(id)}_job_${under(topic)}`;

/** Every key a recipe needs. */
export const recipeKeys = (r: Pick<Recipe, 'id' | 'parts'>): string[] => [
  ...(['name', 'about', 'alt', 'swap'] as const).map((w) => recipeKey(r.id, w)),
  ...r.parts.map((p) => recipeJobKey(r.id, p.topic))
];

/** The callout numbers drawn in a picture: <text> elements holding only a number. */
export const calloutNumbers = (svg: string): Set<number> =>
  new Set([...svg.matchAll(/<text\b[^>]*>\s*(\d+)\s*<\/text>/g)].map((m) => Number(m[1])));

export interface RecipeKnown {
  folder: string;
  machines: ReadonlySet<string>;
  electronics: ReadonlySet<string>;
  lessons: ReadonlySet<string>;
  maps: ReadonlySet<string>;
  /** The English words (content/i18n/en.json). */
  words: ReadonlySet<string>;
  /** picture.svg, or undefined when it is missing. */
  svg: string | undefined;
}

/** Problems that fail the build for one recipe (raw JSON from its folder). */
export function recipeProblems(raw: unknown, known: RecipeKnown): string[] {
  const at = `recipe "${known.folder}"`;
  const parsed = recipeSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const r = parsed.data;
  const problems: string[] = [];
  if (r.id !== known.folder) problems.push(`${at}: id "${r.id}" must match the folder name`);
  if (r.status === 'published' && r.reviewed_by === null)
    problems.push(`${at}: a published recipe needs reviewed_by (a person must review it first)`);
  for (const p of capsGradeProblems(r.caps, r.grades)) problems.push(`${at}: caps: ${p}`);
  const topics = new Set<string>();
  const numbers = new Set<number>();
  for (const p of r.parts) {
    if (!(p.kind === 'machines' ? known.machines : known.electronics).has(p.topic))
      problems.push(`${at}: topic "${p.topic}" not found in content/${p.kind}/`);
    if (topics.has(p.topic)) problems.push(`${at}: topic "${p.topic}" listed twice`);
    if (numbers.has(p.n)) problems.push(`${at}: callout ${p.n} used twice`);
    topics.add(p.topic);
    numbers.add(p.n);
  }
  for (const l of r.lessons)
    if (!known.lessons.has(l)) problems.push(`${at}: lesson "${l}" not found`);
  for (const m of r.maps)
    if (!known.maps.has(m))
      problems.push(`${at}: map "${m}" not found in content/electronics/maps/`);
  for (const key of recipeKeys(r))
    if (!known.words.has(key)) problems.push(`${at}: add "${key}" to content/i18n/en.json`);
  if (known.svg === undefined) problems.push(`${at}: picture.svg not found`);
  else {
    const drawn = calloutNumbers(known.svg);
    for (const p of r.parts)
      if (!drawn.has(p.n)) problems.push(`${at}: callout ${p.n} is not in picture.svg`);
    for (const n of drawn)
      if (!numbers.has(n))
        problems.push(`${at}: picture.svg shows callout ${n}, but no part has it`);
  }
  return problems;
}

/** The recipes that use a topic ("Used in these robots"). */
export const recipesUsing = <R extends Pick<Recipe, 'parts'>>(
  kind: 'machines' | 'electronics',
  topic: string,
  recipes: readonly R[]
): R[] => recipes.filter((r) => r.parts.some((p) => p.kind === kind && p.topic === topic));
