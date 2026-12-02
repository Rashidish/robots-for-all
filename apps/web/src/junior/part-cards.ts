// Loads the Junior part cards at build time and checks them against the topics and words.
import { getCollection } from 'astro:content';
import en from '../../../../content/i18n/en.json';
import raw from '../../../../content/junior/parts/cards.json';
import { showDrafts } from '../lessons/load';
import { isVisible } from '../lessons/schema';
import { partCardProblems, type PartCards } from './parts';

let loaded: Promise<PartCards | null> | undefined;

/** The part cards, or null when they aren't visible in this build (not yet published). */
export function getPartCards(): Promise<PartCards | null> {
  loaded ??= (async () => {
    const [machines, electronics] = await Promise.all([
      getCollection('machines'),
      getCollection('electronics')
    ]);
    const problems = partCardProblems(raw, {
      machines: new Set(machines.map((t) => t.id)),
      electronics: new Set(electronics.map((t) => t.id)),
      words: new Set(Object.keys(en))
    });
    if (problems.length) throw new Error(`Junior part card problems:\n- ${problems.join('\n- ')}`);
    const cards = raw as PartCards;
    return isVisible(cards, showDrafts) ? cards : null;
  })();
  return loaded;
}
