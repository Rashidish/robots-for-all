// The policy packs the programme planner needs (assessment ASM-4a, FR-P1), and the rubric
// library tasks choose from (ASM-4b1): for each phase and
// year, the default scheme's task slots with their type and share of the year mark, and whether
// the scheme's rule is still pending. Published packs only on the live site; the drafts preview
// shows drafts too. Loaded by the planner on the account page when a teacher opens it.
import type { APIRoute } from 'astro';
import { packSchema, slotShares } from '../../../../packages/assess/src/pack';
import { rubricSchema } from '../../../../packages/assess/src/rubric';
import { siteLanguages } from '../site-languages';
import { showDrafts } from '../lessons/load';

const files = import.meta.glob<unknown>('../../../../content/assessment-packs/*/*.json', {
  eager: true,
  import: 'default'
});
// The words for rubrics in every site language (tasks choose a rubric, ASM-4b1; schools start
// their own from one, ASM-4b3).
const words = import.meta.glob<Record<string, string>>('../../../../content/i18n/*.json', {
  eager: true,
  import: 'default'
});
const wordsFor = (lang: string) =>
  Object.entries(words).find(([path]) => path.endsWith(`/${lang}.json`))?.[1] ?? {};

export const GET: APIRoute = () => {
  const rubrics = Object.entries(files).flatMap(([path, raw]) => {
    if (!path.includes('/rubrics/')) return [];
    const parsed = rubricSchema.safeParse(raw);
    if (!parsed.success) return [];
    const r = parsed.data;
    if (r.status !== 'published' && !showDrafts) return [];
    const titles = Object.fromEntries(
      siteLanguages.map((l) => [
        l.code,
        wordsFor(l.code)[r.title] ?? wordsFor('en')[r.title] ?? r.id
      ])
    );
    // The words to start a school's own rubric from (ASM-4b3, FR-T2), in every site language.
    const say = (lang: string, k: string) => wordsFor(lang)[k] ?? wordsFor('en')[k] ?? k;
    const wordsByLang = Object.fromEntries(
      siteLanguages.map((l) => [
        l.code,
        {
          title: say(l.code, r.title),
          criteria: r.criteria.map((c) => ({
            name: say(l.code, c.name),
            levels: c.levels.map((k) => say(l.code, k))
          }))
        }
      ])
    );
    return [{ id: r.id, kind: r.kind, grades: r.grades, titles, words: wordsByLang }];
  });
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
        // For term and year marks on the phone (ASM-5c2): the engine needs the tree and scale.
        reporting: p.reporting,
        year_mark: scheme.year_mark,
        terms: scheme.terms.map((t) => ({
          term: t.term,
          slots: t.slots.map((s) => ({ id: s.id, type: s.type }))
        })),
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
  return new Response(JSON.stringify({ packs, rubrics }), {
    headers: { 'content-type': 'application/json' }
  });
};
