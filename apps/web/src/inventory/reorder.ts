// Inventory IN-b3 (docs/specs/inventory.md IN-6): reorder what is running low. A kit store basket
// (while the store is open) or a shopping list with the catalogue's rand ranges, both worked out
// on the phone from the inventory list; nothing new is stored. The basket holds only kit ids and
// numbers, like the store's own cart: prices are always the server's.
import { setQty, type Cart, type StoreKit } from '../store/cart';
import { isLow, itemName, type Item } from './inventory';

export interface ShoppingLine {
  name: string;
  part: string | null;
  have: number;
  reorderAt: number;
  /** Enough to fill back up to twice the reorder level. */
  buy: number;
  /** The catalogue's rand range for that many, or null for an item not in the catalogue. */
  zar: [number, number] | null;
}

/** The items running low as a shopping list, by name. */
export function shoppingList(
  items: readonly Item[],
  partName: (id: string) => string,
  prices: Record<string, [number, number]>
): ShoppingLine[] {
  return items
    .filter(isLow)
    .map((i) => {
      const reorderAt = i.reorder_level ?? 0;
      const buy = Math.max(1, reorderAt * 2 - i.quantity);
      const each = i.part ? prices[i.part] : undefined;
      return {
        name: itemName(i, partName),
        part: i.part,
        have: i.quantity,
        reorderAt,
        buy,
        zar: each ? ([each[0] * buy, each[1] * buy] as [number, number]) : null
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The list as plain text, to share or copy. */
export function shoppingText(
  lines: readonly ShoppingLine[],
  rand: (zar: [number, number]) => string
): string {
  return lines
    .map((l) => `${String(l.buy)} × ${l.name}${l.zar ? ` (${rand(l.zar)})` : ''}`)
    .join('\n');
}

/**
 * A basket from the store's kits: for each low part, the cheapest refill kit on sale that has it,
 * else the cheapest other kit on sale that has it; one of each kit. Low items with no catalogue
 * part, or no kit that has it, are left for the shopping list.
 */
export function reorderBasket(
  items: readonly Item[],
  kits: readonly StoreKit[]
): { cart: Cart; kits: string[]; unmatched: string[] } {
  const onSale = kits
    .filter((k) => k.status === 'available')
    .sort(
      (a, b) =>
        Number(b.kind === 'refill') - Number(a.kind === 'refill') || a.price_cents - b.price_cents
    );
  let cart: Cart = {};
  const unmatched: string[] = [];
  for (const i of items.filter(isLow)) {
    const kit = i.part ? onSale.find((k) => k.parts.some((p) => p.part === i.part)) : undefined;
    if (kit) cart = setQty(cart, kit.id, 1);
    else unmatched.push(i.id);
  }
  return { cart, kits: Object.keys(cart), unmatched };
}

/** The basket added to the cart already on the phone (one more of each kit). */
export function addToCart(current: Cart, basket: Cart): Cart {
  let out = { ...current };
  for (const [id, n] of Object.entries(basket)) out = setQty(out, id, (out[id] ?? 0) + n);
  return out;
}
