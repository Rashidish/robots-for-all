// The parts catalogue's names and prices for the electronics lab's Print wiring (EL-9), worked
// out when the page is built and passed to the lab, so the lab's script stays small.
import { m } from '../i18n';
import { LAB_SHOP_PARTS, type Shop } from '../lab/wiring';
import { getCatalogue } from './load';

export async function labShop(): Promise<Shop> {
  const catalogue = await getCatalogue();
  const names = m as unknown as Record<string, (() => string) | undefined>;
  const shop: Shop = {};
  for (const id of LAB_SHOP_PARTS) {
    const part = catalogue.get(id);
    if (!part) continue;
    shop[id] = { name: names[`part_${id.replace(/-/g, '_')}_name`]?.() ?? id, zar: part.zar };
  }
  return shop;
}
