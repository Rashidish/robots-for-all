// Loads and checks the parts catalogue at build time (robot-parts-next spec §2.1, §2.4): a broken
// catalogue, or a lesson naming an unknown part, fails the build; old prices warn.
import { getCollection } from 'astro:content';
import raw from '../../../../content/parts/catalogue.json';
import {
  catalogueProblems,
  lessonPartProblems,
  partShown,
  type Part
} from '../../../../packages/settings/src/parts';
import rawStores from '../../../../content/parts/stores.json';
import {
  storesProblems,
  visibleStores,
  type Store
} from '../../../../packages/settings/src/stores';
import { moduleShown } from '../site';

const today = () => new Date().toISOString().slice(0, 10);

/** The shops list (spec §2.6), checked; a broken list fails the build. */
export function getStores(): Store[] {
  const { stores, problems } = storesProblems(rawStores, today());
  if (problems.length) throw new Error(`Shops list problems:\n- ${problems.join('\n- ')}`);
  return stores;
}

/** Where to buy one part: links to the shops a visitor may see, our own shop first. */
export function whereToBuy(
  part: Part | undefined
): { name: string; url: string; draft: boolean }[] {
  // Where to buy is a module with its own site switch (modules MOD-g4o): off, no shop links.
  if (!part?.buy || !moduleShown('where_to_buy')) return [];
  const shown = visibleStores(getStores(), __RFA_SHOW_DRAFTS__);
  return shown.flatMap((s) => {
    const link = part.buy?.find((l) => l.store === s.id);
    return link ? [{ name: s.name, url: link.url, draft: s.reviewed_by === null }] : [];
  });
}

let loaded: Promise<Map<string, Part>> | undefined;

export function getCatalogue(): Promise<Map<string, Part>> {
  loaded ??= (async () => {
    const [machines, electronics, lessons] = await Promise.all([
      getCollection('machines'),
      getCollection('electronics'),
      getCollection('lessons')
    ]);
    const { problems, warnings } = catalogueProblems(raw, today(), {
      stores: new Map(getStores().map((s) => [s.id, s])),
      machines: new Set(machines.map((t) => t.id)),
      electronics: new Set(electronics.map((t) => t.id))
    });
    const every = new Map((raw.parts as unknown as Part[]).map((p) => [p.id, p]));
    for (const lesson of lessons) {
      for (const [i, p] of lesson.data.parts.entries())
        if (p.part && !every.has(p.part))
          problems.push(
            `${lesson.id}: parts[${i}]: part "${p.part}" not found in content/parts/catalogue.json`
          );
      problems.push(
        ...lessonPartProblems(
          {
            id: lesson.id,
            status: lesson.data.status,
            controllers: lesson.data.controllers,
            parts: lesson.data.parts.flatMap((p) => (p.part ? [p.part] : []))
          },
          every
        )
      );
    }
    // A part nobody has checked yet shows on the drafts preview only (CAT-a).
    const parts = new Map([...every].filter(([, p]) => partShown(p, __RFA_SHOW_DRAFTS__)));
    for (const w of warnings) console.warn(`Parts catalogue: ${w}`);
    if (problems.length) throw new Error(`Parts catalogue problems:\n- ${problems.join('\n- ')}`);
    return parts;
  })();
  return loaded;
}
