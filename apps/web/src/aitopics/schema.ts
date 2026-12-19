// Understand AI: one topic per idea about artificial intelligence (spec docs/specs/ai-lab.md AI-19),
// on the shared topic engine (../topics/schema.ts), in content/ai/<id>/. Like Cyber they have no
// stand-ins or real part, and their body has the same four sections: how it works, red flags,
// do this instead, if it already happened.
import { z } from 'astro/zod';
import { CYBER_SECTIONS } from '../cyber/schema';
import {
  publishedNeedsReviewer,
  topicFields,
  topicIdSchema,
  topicRules,
  topicTranslationFields
} from '../topics/schema';

/** The library's three families, in the order it shows them. */
export const AI_FAMILIES = ['inside', 'trust', 'world'] as const;

export type AiFamily = (typeof AI_FAMILIES)[number];

export const AI_FAMILY_EMOJI: Record<AiFamily, string> = {
  inside: '🧠',
  trust: '🔍',
  world: '🌍'
};

/** The same four sections as Cyber topics (AI-19). */
export const AI_SECTIONS = CYBER_SECTIONS;

export const aiTopicId = topicIdSchema('AI topic');

export const aiTopicSchema = topicRules(
  z
    .object(topicFields(AI_FAMILIES, aiTopicId))
    .omit({ stand_ins: true, real_part: true })
    .extend({
      /** Grade R is 0; most AI topics start at Grade 4. */
      grades: z.array(z.number().int().min(0).max(12)).min(1)
    })
);

export const aiTopicTranslationSchema = z
  .object(topicTranslationFields)
  .omit({ stand_ins: true, real_part: true })
  .refine(publishedNeedsReviewer.check, {
    message: publishedNeedsReviewer.message,
    path: ['reviewed_by']
  });
