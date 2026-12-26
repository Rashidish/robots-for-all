// Open designs library (docs/specs/open-designs.md OD-1 to OD-3): an outside design under an open
// licence, rebuilt as a full lesson in our lesson format, with a source block naming the original,
// its maker, its licence and the evidence for it. The build fails on a missing source block or a
// licence we can't use (acceptance 1). The lesson keeps the original's licence, never ours.
import { z } from 'astro/zod';
import { lessonSchema } from '../lessons/schema';

/** The licences we may adapt and share (OD-3); 'permission' needs the maker's written permission. */
export const OPEN_LICENCES = ['CC BY', 'CC BY-SA', 'CC BY-NC', 'CC BY-NC-SA'] as const;
const VERSION = /^(?:2\.0|2\.5|3\.0|4\.0)$/;

/** Why a licence can't be used, or null when it can (OD-3). */
export function licenceProblem(licence: string, permission: string | null): string | null {
  const l = licence.trim();
  if (l === 'permission')
    return permission === null
      ? 'licence "permission" needs the maker’s written permission in permission'
      : null;
  if (/\bND\b|NoDerivatives/i.test(l))
    return 'NoDerivatives licences don’t allow adapting the design';
  if (/\b(L?GPL|MIT|Apache|BSD|MPL)\b/i.test(l))
    return 'software licences are not for content; ask the maker for permission';
  if (/all rights reserved|copyright|©/i.test(l))
    return '"all rights reserved" needs the maker’s written permission (licence: permission)';
  const m = /^(CC (?:BY(?:-NC)?(?:-SA)?))(?: (\S+))?$/.exec(l);
  if (
    !m ||
    !(OPEN_LICENCES as readonly string[]).includes(m[1] ?? '') ||
    (m[2] && !VERSION.test(m[2]))
  )
    return `licence must be one of ${OPEN_LICENCES.join(', ')} (optionally with a version such as 4.0), or "permission"`;
  return null;
}

export const sourceSchema = z
  .object({
    /** The original design's title. */
    title: z.string().min(2).max(120),
    maker: z.string().min(2).max(120),
    /** Where the original is published. */
    url: z.url({ protocol: /^https$/ }),
    licence: z.string().min(2).max(40),
    /** Where the licence is stated (the page, the file, an archived copy): saved per item (§4). */
    licence_evidence: z.string().min(10).max(300),
    /** When we last checked the licence, YYYY-MM-DD. */
    // YAML reads an unquoted 2026-12-25 as a date: both forms are taken, kept as text.
    checked_on: z.preprocess(
      (v) => (v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString().slice(0, 10) : v),
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'checked_on is YYYY-MM-DD')
    ),
    /** A reference to the maker's written permission, or null. */
    permission: z.string().min(3).max(200).nullable().default(null),
    /** What we changed to fit our rules (controllers, safety, CAPS), shown on every page. */
    changes: z.string().min(10).max(400)
  })
  .strict()
  .superRefine((s, ctx) => {
    const why = licenceProblem(s.licence, s.permission);
    if (why) ctx.addIssue({ code: 'custom', message: why, path: ['licence'] });
  });
export type Source = z.infer<typeof sourceSchema>;

/** A full lesson plus its source block (OD-1, OD-2). */
export const openDesignSchema = z.intersection(
  lessonSchema,
  z.object({
    source: sourceSchema
  })
);
export type OpenDesign = z.infer<typeof openDesignSchema>;

/** The credit line's parts (OD-2): "Based on title by maker (licence). Adapted by Robots For All: changes." */
export const credit = (s: Source) => ({
  title: s.title,
  maker: s.maker,
  licence: s.licence === 'permission' ? null : s.licence,
  url: s.url,
  changes: s.changes
});
