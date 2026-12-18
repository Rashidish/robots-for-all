// The CAPS report at build time (spec docs/specs/caps-reference.md §3, CR-6): lessons, Machines,
// Electronics, Cyber and Understand AI topics and robot recipes are checked against the reference
// together, so a reference update lists every item to fix at once. Junior missions and stories check theirs on load.
import { getCollection, type CollectionEntry } from 'astro:content';
import { capsReport, type CapsItem } from '../../../../packages/settings/src/caps';
import { CAPS_PHASES } from '../../../../packages/settings/src/caps-data';

const recipeFiles = import.meta.glob<unknown>('../../../../content/recipes/*/recipe.json', {
  eager: true,
  import: 'default'
});

const numbers = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : [];
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

export async function capsReportLines(lessons: CollectionEntry<'lessons'>[]): Promise<string[]> {
  const [machines, electronics, cyber, ai] = await Promise.all([
    getCollection('machines'),
    getCollection('electronics'),
    getCollection('cyber'),
    getCollection('ai')
  ]);
  const items: CapsItem[] = [
    ...lessons.map((l) => ({
      where: `content/lessons/${l.id}`,
      codes: l.data.caps,
      grades: l.data.grades
    })),
    ...machines.map((t) => ({
      where: `content/machines/${t.id}`,
      codes: t.data.caps,
      grades: t.data.grades
    })),
    ...electronics.map((t) => ({
      where: `content/electronics/${t.id}`,
      codes: t.data.caps,
      grades: t.data.grades
    })),
    ...cyber.map((t) => ({
      where: `content/cyber/${t.id}`,
      codes: t.data.caps,
      grades: t.data.grades
    })),
    ...ai.map((t) => ({
      where: `content/ai/${t.id}`,
      codes: t.data.caps,
      grades: t.data.grades
    })),
    ...Object.entries(recipeFiles).map(([path, raw]) => {
      const r = (raw ?? {}) as Record<string, unknown>;
      return {
        where: `content/recipes/${path.split('/').at(-2) ?? ''}`,
        codes: strings(r['caps']),
        grades: numbers(r['grades'])
      };
    })
  ];
  return capsReport(CAPS_PHASES, items);
}
