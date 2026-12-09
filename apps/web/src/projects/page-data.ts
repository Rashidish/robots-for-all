// What the community project list and page need from the build (PL-b2): their words, catalogue
// prices and part names, and the Machines and Electronics topics' titles. Projects themselves are
// read in the browser (they change after the build).
import { m } from '../i18n';
import { getCatalogue } from '../parts/load';
import { getTopics } from '../topics/load';
import type { Prices } from './library';

const KEYS =
  /^(library_|project_phase_|project_difficulty_|project_level_|project_title_(?!label)|lessons_filter_)/;

// Messages with {placeholders} keep them, filled in on the phone.
const keep = new Proxy({}, { get: (_, key) => `{${String(key)}}` });

export async function libraryData() {
  const labels = Object.fromEntries(
    Object.entries(m)
      .filter(([key]) => KEYS.test(key))
      .map(([key, message]) => [key, (message as (i: unknown) => string)(keep)])
  );
  const words = m as unknown as Record<string, () => string>;
  const catalogue = [...(await getCatalogue()).values()];
  const prices: Prices = Object.fromEntries(catalogue.map((p) => [p.id, p.zar]));
  const partNames = Object.fromEntries(
    catalogue.map((p) => [p.id, words[`part_${p.id.replace(/-/g, '_')}_name`]?.() ?? p.id])
  );
  const titles = async (kind: 'machines' | 'electronics') =>
    Object.fromEntries((await getTopics(kind)).map((t) => [t.id, t.data.title]));
  return {
    labels,
    prices,
    partNames,
    machines: await titles('machines'),
    electronics: await titles('electronics')
  };
}
