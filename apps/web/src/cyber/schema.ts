// Cyber: one topic per online threat or safe habit (spec docs/specs/cyber.md CY-1), on the shared
// topic engine (../topics/schema.ts). Cyber topics have no stand-ins or real part; their body has
// the Lookout Check sections instead of "Try it", and they start at Grade R (Book 1).
import { z } from 'astro/zod';
import {
  publishedNeedsReviewer,
  topicFields,
  topicIdSchema,
  topicRules,
  topicTranslationFields
} from '../topics/schema';

/** The library's three families, in the order it shows them. */
export const CYBER_FAMILIES = ['accounts', 'scams', 'people'] as const;

export type CyberFamily = (typeof CYBER_FAMILIES)[number];

export const CYBER_FAMILY_EMOJI: Record<CyberFamily, string> = {
  accounts: '🔐',
  scams: '🎣',
  people: '🤝'
};

/** A Cyber topic's `##` sections, in order (CY-1: how it works, red flags, do this instead, if it already happened). */
export const CYBER_SECTIONS = [
  'How it works',
  'Red flags',
  'Do this instead',
  'If it already happened'
] as const;

export const cyberId = topicIdSchema('Cyber topic');

export const cyberSchema = topicRules(
  z
    .object(topicFields(CYBER_FAMILIES, cyberId))
    .omit({ stand_ins: true, real_part: true })
    .extend({
      /** Grade R is 0 (Book 1 is for Grades R–3). */
      grades: z.array(z.number().int().min(0).max(12)).min(1)
    })
);

export const cyberTranslationSchema = z
  .object(topicTranslationFields)
  .omit({ stand_ins: true, real_part: true })
  .refine(publishedNeedsReviewer.check, {
    message: publishedNeedsReviewer.message,
    path: ['reviewed_by']
  });
