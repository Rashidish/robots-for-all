// Junior part cards (robot-parts-next spec §5): eight wordless cards for Grades R–2 (wheel, lever,
// gear, spring, battery, light, motor, button), each with a picture of the part, a "find it at
// home" picture and a ready-made sound. Checked when the site is built.
import { SOUND_NAMES, type PartSound } from './part-sounds';

export const PART_CARDS = [
  'wheel',
  'lever',
  'gear',
  'spring',
  'battery',
  'light',
  'motor',
  'button'
] as const;
export type PartCardId = (typeof PART_CARDS)[number];

export interface Shape {
  d: string;
  fill: string;
}
export interface PartCard {
  id: PartCardId;
  kind: 'machines' | 'electronics';
  topic: string;
  sound: PartSound;
  picture: Shape[];
  home: Shape[];
}
export interface PartCards {
  status: 'draft' | 'in_review' | 'published';
  ai_generated: boolean;
  reviewed_by: string | null;
  cards: PartCard[];
}

const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
const COLOUR = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;
const STATUSES = ['draft', 'in_review', 'published'];

/** The words keys for a card: its name and the "find it at home" sentence. */
export const partCardKey = (id: string, which: 'name' | 'home'): string =>
  which === 'name' ? `junior_part_${id}` : `junior_part_${id}_home`;

/** What is wrong with the part cards file; empty when it is fine. */
export function partCardProblems(
  value: unknown,
  known: { machines: Set<string>; electronics: Set<string>; words: Set<string> }
): string[] {
  const where = 'content/junior/parts/cards.json';
  const v = value as Partial<PartCards> | null;
  if (!v || typeof v !== 'object') return [`${where}: not an object`];
  const p: string[] = [];
  if (!STATUSES.includes(String(v.status)))
    p.push(`${where}: "status" must be draft, in_review or published`);
  if (v.status === 'published' && !v.reviewed_by) p.push(`${where}: published needs "reviewed_by"`);
  const cards = Array.isArray(v.cards) ? v.cards : [];
  const ids = cards.map((c) => c?.id);
  if (ids.join() !== PART_CARDS.join())
    p.push(`${where}: the cards must be ${PART_CARDS.join(', ')}, in that order`);
  for (const c of cards) {
    const at = `${where}: card "${String(c?.id)}"`;
    if (c?.kind !== 'machines' && c?.kind !== 'electronics')
      p.push(`${at}: "kind" must be machines or electronics`);
    else if (!known[c.kind].has(c.topic)) p.push(`${at}: no ${c.kind} topic "${String(c.topic)}"`);
    if (!SOUND_NAMES.includes(c?.sound))
      p.push(`${at}: "sound" must be one of ${SOUND_NAMES.join(', ')}`);
    for (const which of ['picture', 'home'] as const) {
      const shapes = c?.[which];
      if (!Array.isArray(shapes) || shapes.length === 0 || shapes.length > 12) {
        p.push(`${at}: "${which}" must have 1–12 shapes`);
        continue;
      }
      // Paths only: pictures carry no words (CLAUDE.md §6).
      shapes.forEach((s, i) => {
        if (typeof s?.d !== 'string' || !PATH.test(s.d))
          p.push(`${at}: ${which} shape ${i + 1} must be a plain SVG path`);
        if (!COLOUR.test(String(s?.fill)))
          p.push(`${at}: ${which} shape ${i + 1} fill must be a colour like #1c5fb8`);
      });
    }
    for (const which of ['name', 'home'] as const) {
      const key = partCardKey(String(c?.id), which);
      if (!known.words.has(key)) p.push(`${at}: add "${key}" to content/i18n/en.json`);
    }
  }
  return p;
}
