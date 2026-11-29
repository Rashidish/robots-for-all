// Machines: one topic per part or mechanism (spec docs/specs/machines.md). Used by the content
// collection at build time and by unit tests. The format and checks are the shared topic engine
// (../topics/schema.ts), also used by Electronics.
import { z } from 'astro/zod';
import {
  CARD_MAX_WORDS,
  checkSections,
  lessonsUsing,
  linkProblems,
  publishedNeedsReviewer,
  TOPIC_SECTIONS,
  topicFields,
  topicIdSchema,
  topicRules,
  topicTranslationFields,
  translationProblems,
  wordCount
} from '../topics/schema';

export { CARD_MAX_WORDS, checkSections, linkProblems, wordCount };

/** Topic families, in the order the Machine library shows them. */
export const MACHINE_FAMILIES = [
  'gears',
  'levers',
  'linkages',
  'cams-cranks',
  'pulleys',
  'wheels-bearings',
  'springs-dampers',
  'fasteners'
] as const;

export type MachineFamily = (typeof MACHINE_FAMILIES)[number];

/** The body's `##` sections, in order (FR-2). */
export const MACHINE_SECTIONS = TOPIC_SECTIONS;

export const machineId = topicIdSchema('machine');

export const machineSchema = topicRules(z.object(topicFields(MACHINE_FAMILIES, machineId)));

export type Machine = z.infer<typeof machineSchema>;

/** Lessons that use a topic ("Used in", FR-7): worked out, never typed by hand. */
export function usedIn<L extends { id: string; machines: readonly string[] }>(
  topic: string,
  lessons: readonly L[]
): L[] {
  return lessonsUsing(topic, lessons, (l) => l.machines);
}

/**
 * A topic translation, content/machines/<id>/index.<lang>.md (machines spec FR-10): only the
 * translated words, in the same order as the English topic, plus its own review status. Facts
 * (family, grades, links, adult help) always come from the English topic.
 */
export const machineTranslationSchema = z
  .object(topicTranslationFields)
  .strict()
  .refine(publishedNeedsReviewer.check, {
    message: publishedNeedsReviewer.message,
    path: ['reviewed_by']
  });

export type MachineTranslation = z.infer<typeof machineTranslationSchema>;

/** Problems with a topic translation: its words must line up with the English topic. */
export const machineTranslationProblems = translationProblems;
