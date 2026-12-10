// Kit store KS-a2 (spec KS-1, KS-2, KS-10): the kits on sale and a cart kept on this device.
// Kits and their prices come from the database (store_kits), which returns nothing while the
// kit_store legal switch is off and nothing to a learner's session. The cart holds only kit ids
// and numbers; prices are always the server's, and a quote or order is priced again there.

export interface StoreKit {
  id: string;
  kind: 'robot' | 'class' | 'refill';
  name: string;
  about: string | null;
  source: string | null;
  groups: number | null;
  status: 'available' | 'sold_out' | 'coming_soon';
  price_cents: number;
  vat_cents: number;
  delivery_cents: number;
  parts: { part: string; qty: number }[];
}

/** Kit id → how many. */
export type Cart = Record<string, number>;

export const CART_KEY = 'rfa-cart';
export const MAX_QTY = 99;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The cart saved on this device; anything odd in it is dropped. */
export function readCart(store: Store | null): Cart {
  try {
    const raw: unknown = JSON.parse(store?.getItem(CART_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const cart: Cart = {};
    for (const [id, n] of Object.entries(raw as Record<string, unknown>))
      if (ID.test(id) && typeof n === 'number' && Number.isInteger(n) && n >= 1)
        cart[id] = Math.min(n, MAX_QTY);
    return cart;
  } catch {
    return {};
  }
}

export function writeCart(store: Store | null, cart: Cart): void {
  try {
    if (Object.keys(cart).length === 0) store?.removeItem(CART_KEY);
    else store?.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    // Storage blocked: the cart lasts for this page only.
  }
}

/** The cart with this kit set to n (0 removes it). */
export function setQty(cart: Cart, id: string, n: number): Cart {
  const q = Math.max(0, Math.min(MAX_QTY, Math.floor(n)));
  const next = Object.fromEntries(Object.entries(cart).filter(([k]) => k !== id));
  if (q > 0) next[id] = q;
  return next;
}

export interface CartLine {
  kit: StoreKit;
  qty: number;
}
export interface CartTotals {
  lines: CartLine[];
  /** Kits in the cart that are no longer on sale (removed, sold out or coming soon). */
  gone: string[];
  subtotal: number;
  vat: number;
  /** One delivery per order: the fee of the largest box in the cart. */
  delivery: number;
  total: number;
}

/** What the cart costs at the server's prices, in cents. */
export function cartTotals(cart: Cart, kits: readonly StoreKit[]): CartTotals {
  const byId = new Map(kits.map((k) => [k.id, k]));
  const lines: CartLine[] = [];
  const gone: string[] = [];
  for (const [id, qty] of Object.entries(cart)) {
    const kit = byId.get(id);
    if (kit && kit.status === 'available') lines.push({ kit, qty });
    else gone.push(id);
  }
  const subtotal = lines.reduce((s, l) => s + l.kit.price_cents * l.qty, 0);
  const vat = lines.reduce((s, l) => s + l.kit.vat_cents * l.qty, 0);
  const delivery = lines.reduce((d, l) => Math.max(d, l.kit.delivery_cents), 0);
  return { lines, gone, subtotal, vat, delivery, total: subtotal + vat + delivery };
}

/** Cents as rand for the page, e.g. 129950 → "R1 299.50". */
export function rand(cents: number, lang = 'en'): string {
  return `R${(cents / 100).toLocaleString(`${lang}-ZA`, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

/** Is a learner signed in on this phone? Then the store shows nothing and asks for an adult. */
export function learnerHere(session: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return Boolean(session?.getItem('rfa-learner-now'));
  } catch {
    return false;
  }
}

/** The kits on sale, read signed out (the /db/ proxy adds only the public key). */
/**
 * Kits that hold every part of a list, enough of each (project library PL-d4): only kits on sale
 * now, cheapest first. A list with no parts has no kit.
 */
export function coveringKits(
  parts: readonly { part: string; qty: number }[],
  kits: readonly StoreKit[]
): StoreKit[] {
  if (parts.length === 0) return [];
  return kits
    .filter(
      (k) =>
        k.status === 'available' &&
        parts.every((p) => k.parts.some((x) => x.part === p.part && x.qty >= p.qty))
    )
    .sort((a, b) => a.price_cents - b.price_cents);
}

/** The store showing only some kits: /store/#kits=a,b (PL-d4). */
export const kitsHash = (ids: readonly string[]) => `#kits=${ids.join(',')}`;

/** Kit ids from a #kits= address, or null. */
export function kitsFromHash(hash: string): string[] | null {
  const m = /^#kits=([a-z0-9-]{1,60}(?:,[a-z0-9-]{1,60}){0,9})$/.exec(hash);
  return m?.[1] ? m[1].split(',') : null;
}

export async function loadKits(post: typeof fetch): Promise<StoreKit[]> {
  const r = await post('/db/rest/v1/rpc/store_kits', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'omit',
    body: '{}'
  });
  if (!r.ok) throw new Error(`store ${r.status}`);
  return (await r.json()) as StoreKit[];
}
