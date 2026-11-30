// Loads and checks the parts catalogue at build time (robot-parts-next spec §2.1, §2.4): a broken
// catalogue, or a lesson naming an unknown part, fails the build; old prices warn.
import { getCollection } from 'astro:content';
import raw from '../../../../content/parts/catalogue.json';
import { catalogueProblems, type Part } from '../../../../packages/settings/src/parts';

let loaded: Promise<Map<string, Part>> | undefined;

export function getCatalogue(): Promise<Map<string, Part>> {
  loaded ??= (async () => {
    const [machines, electronics, lessons] = await Promise.all([
      getCollection('machines'),
      getCollection('electronics'),
      getCollection('lessons')
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const { problems, warnings } = catalogueProblems(raw, today, {
      machines: new Set(machines.map((t) => t.id)),
      electronics: new Set(electronics.map((t) => t.id))
    });
    const parts = new Map((raw.parts as unknown as Part[]).map((p) => [p.id, p]));
    for (const lesson of lessons)
      for (const [i, p] of lesson.data.parts.entries())
        if (p.part && !parts.has(p.part))
          problems.push(
            `${lesson.id}: parts[${i}]: part "${p.part}" not found in content/parts/catalogue.json`
          );
    for (const w of warnings) console.warn(`Parts catalogue: ${w}`);
    if (problems.length) throw new Error(`Parts catalogue problems:\n- ${problems.join('\n- ')}`);
    return parts;
  })();
  return loaded;
}
