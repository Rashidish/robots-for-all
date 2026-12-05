// The policy packs the programme planner needs (assessment ASM-4a, FR-P1): for each phase and
// year, the default scheme's task slots with their type and share of the year mark, and whether
// the scheme's rule is still pending. Published packs only on the live site; the drafts preview
// shows drafts too. Loaded by the planner on the account page when a teacher opens it.
import type { APIRoute } from 'astro';
import { packSchema, slotShares } from '../../../../packages/assess/src/pack';
import { showDrafts } from '../lessons/load';

const files = import.meta.glob<unknown>('../../../../content/assessment-packs/*/*.json', {
  eager: true,
  import: 'default'
});

export const GET: APIRoute = () => {
  const packs = Object.values(files).flatMap((raw) => {
    const parsed = packSchema.safeParse(raw);
    if (!parsed.success) return [];
    const p = parsed.data;
    if (p.status !== 'published' && !showDrafts) return [];
    const scheme = p.schemes.find((s) => s.default);
    if (!scheme) return [];
    const shares = slotShares(scheme);
    return [
      {
        phase: p.phase,
        year: p.year,
        version: p.version,
        grades: p.grades,
        kind: p.kind,
        scheme: scheme.id,
        label: scheme.label,
        pending: scheme.source.status === 'pending',
        slots: scheme.terms.flatMap((t) =>
          t.slots.map((s) => ({
            id: s.id,
            term: t.term,
            type: s.type,
            share: Math.round((shares.get(s.id) ?? 0) * 100) / 100
          }))
        )
      }
    ];
  });
  return new Response(JSON.stringify({ packs }), {
    headers: { 'content-type': 'application/json' }
  });
};
