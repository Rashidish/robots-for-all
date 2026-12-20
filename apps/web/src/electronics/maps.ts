// Electronics maps (electronics spec EL-6, EL-7, §5): a wordless drawing of a whole robot or
// device, content/electronics/maps/<id>/map.svg, with map.json listing its numbered parts. Each
// part opens its topic's card. A part whose topic isn't written yet is a placeholder: it names
// the topic it will get (`planned`) and shows only its number and family (owner, 2026-11-29).
import { z } from 'astro/zod';
import {
  mapWordsSource,
  translationHash,
  translationView
} from '../../../../packages/settings/src/translation';
import { diagramWords } from '../lessons/diagram-words';
import { historyField } from '../topics/schema';
import { ELECTRONICS_FAMILIES } from './schema';

/** The three maps, in the order the library shows them (§5). */
export const MAP_ORDER = [
  'robot-body',
  'two-wheel-car',
  'rhino-collar',
  'microbit-board',
  'pico-board',
  'esp-board'
];

/** The most a map's picture may weigh, uncompressed (§6: under 30 KB). */
export const MAP_MAX_BYTES = 30_000;

const topicId = z.string().regex(/^[a-z]+(-[a-z]+)*$/);

export const mapSchema = z
  .object({
    id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
    title: z.string().min(3).max(60),
    /** What the whole picture shows, for screen readers. */
    alt: z.string().min(10).max(400),
    /** One brief historical fact (required; owner 2026-11-29). */
    history: historyField(),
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
      .min(5),
    /** "Find it" challenges (board-care MB-3): a question and the callout number that answers it. */
    find: z
      .array(z.object({ q: z.string().min(5).max(120), n: z.number().int().min(1) }).strict())
      .min(1)
      .max(8)
      .optional()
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
  for (const f of map.find ?? [])
    if (!ns.includes(f.n)) out.push(`${at}: Find it "${f.q}": part ${f.n} is not on the map`);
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

/**
 * A map translation, content/electronics/maps/<id>/map.<lang>.json (EL-13): only the words, in the
 * English map's order, plus its own review status. Positions, families and topics come from
 * map.json.
 */
export const mapTranslationSchema = z
  .object({
    title: z.string().min(2).max(80),
    alt: z.string().min(10).max(500),
    /** Each part's words, in the order of map.json's hotspots. */
    hotspots: z.array(z.string().min(2).max(160)),
    /** Each Find it question, in the order of map.json's find. */
    find: z.array(z.string().min(3).max(160)).optional(),
    history: historyField(),
    /** `npm run translation-hash -- <map id>`. */
    translated_from: z.string().regex(/^[0-9a-f]{16}$/, 'translated_from is 16 hex characters'),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict()
  .refine((t) => t.status !== 'published' || t.reviewed_by !== null, {
    message: 'A published translation needs reviewed_by (a reviewer who reads the language)',
    path: ['reviewed_by']
  });

export type MapTranslation = z.infer<typeof mapTranslationSchema>;

/** The `translated_from` value for a map: its words and its picture. */
export const mapHash = (map: ElectronicsMap, svg: string): Promise<string> =>
  translationHash(mapWordsSource(map), [{ name: 'map.svg', text: svg }]);

/** Problems with a map translation against its English map. */
export function mapTranslationProblems(map: ElectronicsMap, t: MapTranslation): string[] {
  const out =
    t.hotspots.length === map.hotspots.length
      ? []
      : [
          `hotspots: the English map has ${map.hotspots.length} parts, this has ${t.hotspots.length}`
        ];
  if (Boolean(map.history) !== Boolean(t.history))
    out.push('history: give it when, and only when, the English map has one');
  if ((map.find?.length ?? 0) !== (t.find?.length ?? 0))
    out.push(
      `find: the English map has ${map.find?.length ?? 0} Find it questions, this has ${t.find?.length ?? 0}`
    );
  return out;
}

const translationFiles = import.meta.glob<unknown>(
  '../../../../content/electronics/maps/*/map.*.json',
  { eager: true, import: 'default' }
);

export interface MapWords {
  title: string;
  alt: string;
  /** Each part's words, by callout number. */
  parts: Map<number, string>;
  history?: string | undefined;
  /** Each Find it question, in map.json's order. */
  find: string[];
  /** The language the words are in. */
  lang: string;
  notice: 'english' | 'draft' | 'stale' | null;
}

/**
 * A map's words for a page in `lang`: a translation when one may be shown (published and up to
 * date; the drafts preview shows every one, with a notice), else the English words.
 */
export async function mapWords(
  loaded: LoadedMap,
  lang: string,
  languages: ReadonlySet<string>,
  showDrafts: boolean
): Promise<MapWords> {
  const { map, svg } = loaded;
  const english: MapWords = {
    title: map.title,
    alt: map.alt,
    parts: new Map(map.hotspots.map((h) => [h.n, h.alt])),
    history: map.history,
    find: (map.find ?? []).map((f) => f.q),
    lang: 'en',
    notice: lang === 'en' ? null : 'english'
  };
  const problems: string[] = [];
  let found: MapTranslation | undefined;
  for (const [path, raw] of Object.entries(translationFiles)) {
    const [folder, file] = path.split('/').slice(-2);
    const code = /^map\.([a-z]{2,3})\.json$/.exec(file ?? '')?.[1];
    if (folder !== map.id) continue;
    const where = `maps/${folder}/${file ?? ''}`;
    if (!code || !languages.has(code)) {
      problems.push(`${where}: not a language in content/i18n/languages.json`);
      continue;
    }
    const parsed = mapTranslationSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        problems.push(`${where}: ${issue.path.join('.')}: ${issue.message}`);
      continue;
    }
    for (const p of mapTranslationProblems(map, parsed.data)) problems.push(`${where}: ${p}`);
    if (code === lang) found = parsed.data;
  }
  if (problems.length > 0) throw new Error(`Map translation problems:\n- ${problems.join('\n- ')}`);
  if (lang === 'en' || !found) return english;
  const stale = found.translated_from !== (await mapHash(map, svg));
  const view = translationView(found.status, stale, showDrafts);
  if (view === 'english') return english;
  const t = found;
  return {
    title: t.title,
    alt: t.alt,
    parts: new Map(map.hotspots.map((h, i) => [h.n, t.hotspots[i] ?? h.alt])),
    history: t.history ?? map.history,
    find: (map.find ?? []).map((f, i) => t.find?.[i] ?? f.q),
    lang,
    notice: view === 'live' ? null : view
  };
}
