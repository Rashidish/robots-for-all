// Electronics: one topic per electronic part or idea (spec docs/specs/electronics.md), on the
// shared topic engine (../topics/schema.ts) with five body families, a voltage and, for the
// microcontroller topic, the board comparison (EL-8).
import { z } from 'astro/zod';
import {
  lessonsUsing,
  publishedNeedsReviewer,
  topicFields,
  topicIdSchema,
  topicRules,
  topicTranslationFields
} from '../topics/schema';

/** The body comparison (owner decision 2026-11-29), in the order the library shows them. */
export const ELECTRONICS_FAMILIES = ['brain', 'senses', 'muscles', 'nerves', 'power'] as const;

export type ElectronicsFamily = (typeof ELECTRONICS_FAMILIES)[number];

export const FAMILY_EMOJI: Record<ElectronicsFamily, string> = {
  brain: '🧠',
  senses: '👀',
  muscles: '💪',
  nerves: '🔌',
  power: '🔋'
};

/** Battery-only, low voltage (CLAUDE.md §8, spec §8): the build fails above this. */
export const MAX_VOLTS = 6;

export const electronicsId = topicIdSchema('electronics topic');

/** The volts named in a voltage like "3 V (2 × AA)" or "3–6 V". */
export function volts(voltage: string): number[] {
  return [...voltage.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:[–-]\s*(\d+(?:[.,]\d+)?)\s*)?V\b/g)].flatMap(
    (m) => [m[1], m[2]].flatMap((n) => (n ? [Number(n.replace(',', '.'))] : []))
  );
}

const board = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    /** The board's product name (not translated). */
    name: z.string().min(2),
    good_for: z.string().min(3),
    wireless: z.array(z.string().min(2)).default([]),
    power: z.string().min(2),
    /** Rough price in rand ("rough, 2026"), one place to edit. */
    price_zar: z.string().regex(/^\d+(–\d+)?$/, 'a rand amount or range like 300–450'),
    lessons: z.array(z.string().regex(/^p[1-3]-[a-z]+-\d{2}$/)).default([])
  })
  .strict();

export const electronicsSchema = topicRules(
  z.object({
    ...topicFields(ELECTRONICS_FAMILIES, electronicsId),
    /** Shown in the safety box; the build fails above MAX_VOLTS (spec §8). */
    voltage: z
      .string()
      .min(2)
      .refine((v) => volts(v).length > 0, {
        message: 'voltage names the volts, like "3 V (2 × AA)"'
      })
      .refine((v) => volts(v).every((n) => n <= MAX_VOLTS), {
        message: `battery-only, low voltage: at most ${MAX_VOLTS} V`
      })
      .optional(),
    /** The microcontroller topic's board comparison (EL-8). */
    boards: z.array(board).default([]),
    /** A starting circuit for the electronics lab on the page (lab EL-1): content/circuits/<id>.json. */
    lab: z
      .string()
      .regex(
        /^[a-z0-9]+(-[a-z0-9]+)*$/,
        'circuit ids are file names in content/circuits without .json'
      )
      .nullable()
      .default(null)
  })
).refine((t) => t.family !== 'power' || t.voltage !== undefined, {
  message: 'Power topics give their voltage (shown in the safety box)',
  path: ['voltage']
});

export type Electronics = z.infer<typeof electronicsSchema>;

/** Does the topic page show its safety box at the top (EL-2)? Power, or a part run from a battery. */
export const safetyFirst = (t: Pick<Electronics, 'family' | 'voltage'>): boolean =>
  t.family === 'power' || t.voltage !== undefined;

/** Lessons that use a topic ("Used in"): worked out from their `electronics` lists. */
export function usedIn<L extends { id: string; electronics: readonly string[] }>(
  topic: string,
  lessons: readonly L[]
): L[] {
  return lessonsUsing(topic, lessons, (l) => l.electronics);
}

/** A topic translation, content/electronics/<id>/index.<lang>.md (EL-13), as Machines FR-10. */
export const electronicsTranslationSchema = z
  .object({
    ...topicTranslationFields,
    /** Each board's "good for", in the English topic's order. */
    boards_good_for: z.array(z.string().min(3)).default([])
  })
  .strict()
  .refine(publishedNeedsReviewer.check, {
    message: publishedNeedsReviewer.message,
    path: ['reviewed_by']
  });
