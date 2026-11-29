// Electronics maps (electronics spec EL-6, EL-7, §5): a wordless drawing of a whole robot or
// device, content/electronics/maps/<id>/map.svg, with map.json listing its numbered parts. Each
// part opens its topic's card. A part whose topic isn't written yet is a placeholder: it names
// the topic it will get (`planned`) and shows only its number and family (owner, 2026-11-29).
import { z } from 'astro/zod';
import { diagramWords } from '../lessons/diagram-words';
import { ELECTRONICS_FAMILIES } from './schema';

/** The three maps, in the order the library shows them (§5). */
export const MAP_ORDER = ['robot-body', 'two-wheel-car', 'rhino-collar'];

/** The most a map's picture may weigh, uncompressed (§6: under 30 KB). */
export const MAP_MAX_BYTES = 30_000;

const topicId = z.string().regex(/^[a-z]+(-[a-z]+)*$/);

export const mapSchema = z
  .object({
    id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
    title: z.string().min(3).max(60),
    /** What the whole picture shows, for screen readers. */
    alt: z.string().min(10).max(400),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable(),
    hotspots: z
      .array(
        z
          .object({
            /** The callout number in the picture. */
            n: z.number().int().min(1),
            family: z.enum(ELECTRONICS_FAMILIES),
            /** The Electronics topic this part opens, or null while it is a placeholder. */
            topic: topicId.nullable(),
            /** A placeholder's future topic (spec §2), written in E-5. */
            planned: topicId.optional(),
            x: z.number().min(0),
            y: z.number().min(0),
            r: z.number().min(12).max(60),
            /** What this part is, in this map: "the motors that turn the wheels". */
            alt: z.string().min(3).max(120)
          })
          .strict()
          .refine((h) => (h.topic === null) === (h.planned !== undefined), {
            message: 'a part has a topic, or (while it is a placeholder) a planned topic'
          })
      )
      .min(5)
  })
  .strict()
  .refine((m) => m.status !== 'published' || m.reviewed_by !== null, {
    message: 'A published map needs reviewed_by (a person must review it first)',
    path: ['reviewed_by']
  });

export type ElectronicsMap = z.infer<typeof mapSchema>;

/** The callout numbers drawn in the picture. */
const calloutsIn = (svg: string): number[] =>
  [...svg.matchAll(/<text\b[^>]*>\s*(\d+)\s*</g)].map((m) => Number(m[1]));

/** Problems with one map; `topics` are the Electronics topic ids that exist. */
export function mapProblems(
  folder: string,
  map: ElectronicsMap,
  svg: string,
  topics: ReadonlySet<string>
): string[] {
  const out: string[] = [];
  const at = `maps/${folder}`;
  if (map.id !== folder) out.push(`${at}: map.json id "${map.id}" must match the folder name`);
  const ns = map.hotspots.map((h) => h.n);
  const dup = ns.filter((n, i) => ns.indexOf(n) !== i);
  if (dup.length) out.push(`${at}: callout numbers used twice: ${[...new Set(dup)].join(', ')}`);
  const drawn = [...new Set(calloutsIn(svg))].sort((a, b) => a - b);
  const listed = [...new Set(ns)].sort((a, b) => a - b);
  if (drawn.join() !== listed.join())
    out.push(
      `${at}: map.svg shows callouts ${drawn.join(', ')}, map.json lists ${listed.join(', ')}`
    );
  for (const family of ELECTRONICS_FAMILIES)
    if (!map.hotspots.some((h) => h.family === family))
      out.push(`${at}: every map shows all five families; "${family}" is missing`);
  for (const h of map.hotspots) {
    if (h.topic !== null && !topics.has(h.topic))
      out.push(`${at}: part ${h.n}: topic "${h.topic}" not found in content/electronics/`);
    if (h.planned !== undefined && topics.has(h.planned))
      out.push(`${at}: part ${h.n}: "${h.planned}" is written now: set topic and remove planned`);
  }
  if (map.status === 'published' && map.hotspots.some((h) => h.topic === null))
    out.push(`${at}: a published map has a topic for every part (no placeholders)`);
  const words = diagramWords(svg);
  if (words.length) out.push(`${at}: map.svg carries words: ${words.join(', ')}`);
  if (svg.length > MAP_MAX_BYTES)
    out.push(`${at}: map.svg is ${Math.round(svg.length / 1000)} KB; keep it under 30 KB`);
  return out;
}

const jsonFiles = import.meta.glob<unknown>('../../../../content/electronics/maps/*/map.json', {
  eager: true,
  import: 'default'
});
const svgFiles = import.meta.glob<string>('../../../../content/electronics/maps/*/map.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
});

export interface LoadedMap {
  map: ElectronicsMap;
  /** The picture, ready to put inline (no extra request, works offline). */
  svg: string;
  /** Its viewBox, for the layer of tappable parts over it. */
  viewBox: string;
}

/**
 * Every map, checked against the Electronics topics that exist (`all`); a problem fails the
 * build. Returns the maps visible in this build, in MAP_ORDER.
 */
export function loadMaps(
  all: ReadonlySet<string>,
  visible: (status: string) => boolean
): LoadedMap[] {
  const problems: string[] = [];
  const out: LoadedMap[] = [];
  for (const [path, raw] of Object.entries(jsonFiles)) {
    const folder = path.split('/').at(-2) ?? '';
    const parsed = mapSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        problems.push(`maps/${folder}/map.json: ${issue.path.join('.')}: ${issue.message}`);
      continue;
    }
    const svg = svgFiles[path.replace(/map\.json$/, 'map.svg')];
    if (svg === undefined) {
      problems.push(`maps/${folder}: map.svg not found`);
      continue;
    }
    problems.push(...mapProblems(folder, parsed.data, svg, all));
    const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 360 300';
    out.push({ map: parsed.data, svg: svg.replace(/<\?xml[^>]*\?>\s*/, '').trim(), viewBox });
  }
  if (problems.length > 0) throw new Error(`Electronics map problems:\n- ${problems.join('\n- ')}`);
  const rank = (id: string) => (MAP_ORDER.includes(id) ? MAP_ORDER.indexOf(id) : MAP_ORDER.length);
  return out
    .filter((m) => visible(m.map.status))
    .sort((a, b) => rank(a.map.id) - rank(b.map.id) || a.map.id.localeCompare(b.map.id));
}
