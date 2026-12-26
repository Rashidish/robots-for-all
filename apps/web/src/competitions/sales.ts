// Event builder EV-58 (EV-k3g; migration 0302): an event's merchandise and donations on
// /competitions/sales/?c=<id>. The database prices every order and checks every change; these
// helpers only shape forms, baskets and what the page shows.
import { hasCardNumber } from '../security/card-number';
import { centsFrom } from './tickets';

export interface MerchItem {
  id: string;
  name: string;
  about: string | null;
  price_cents: number;
  sizes: string[];
  on_sale: boolean;
  stock: number | null;
  left: number | null;
}

export interface SaleLine {
  item: string;
  name: string;
  size: string | null;
  qty: number;
  unit_cents: number;
}

export interface MyOrder {
  reference: string;
  lines: SaleLine[];
  donation_cents: number;
  total_cents: number;
  status: 'awaiting_payment' | 'paid';
  collected: boolean;
  created_at: string;
}

export interface PaidOrder {
  reference: string;
  buyer: string;
  lines: SaleLine[];
  donation_cents: number;
  total_cents: number;
  collected: boolean;
}

export interface Sales {
  id: string;
  name: string;
  can_edit: boolean;
  merch_on: boolean;
  donations_on: boolean;
  donations_set: boolean;
  donation_note: string | null;
  charge_block: string | null;
  items: MerchItem[];
  mine: MyOrder[];
  orders: PaidOrder[] | null;
  totals: { orders: number; merch_cents: number; donation_cents: number } | null;
}

/** One basket line as the page holds it: how many of an item, in which size. */
export interface BasketLine {
  qty: number;
  size: string;
}

/** The lines to order: items with a quantity, in the database's shape. */
export function orderLines(
  items: readonly MerchItem[],
  basket: Readonly<Record<string, BasketLine>>
): { item: string; size: string | null; qty: number }[] {
  return items.flatMap((i) => {
    const b = basket[i.id];
    if (!b || b.qty < 1) return [];
    return [{ item: i.id, size: i.sizes.length ? b.size || null : null, qty: b.qty }];
  });
}

/** What the basket costs before the donation, in cents (the database works out the real total). */
export function basketCents(
  items: readonly MerchItem[],
  basket: Readonly<Record<string, BasketLine>>
): number {
  return items.reduce((sum, i) => sum + (basket[i.id]?.qty ?? 0) * i.price_cents, 0);
}

/** Problems with an order before it goes to the database: label keys. */
export function basketProblems(
  items: readonly MerchItem[],
  basket: Readonly<Record<string, BasketLine>>,
  donation: string
): string[] {
  const out: string[] = [];
  const lines = orderLines(items, basket);
  for (const l of lines) {
    const i = items.find((x) => x.id === l.item);
    if (i && i.sizes.length && !l.size) out.push('comp_sale_pick_size');
    if (i && i.left !== null && l.qty > i.left) out.push('comp_sale_not_enough');
    if (l.qty > 20) out.push('comp_sale_too_many');
  }
  const give = donation.trim() ? centsFrom(donation) : 0;
  if (give === null || (give !== 0 && (give < 1000 || give > 1_000_000)))
    out.push('comp_sale_give_range');
  if (!lines.length && give === 0) out.push('comp_sale_nothing');
  return [...new Set(out)];
}

/** The donation in cents from what was typed (0 when empty, null when it isn't a price). */
export const donationCents = (text: string): number | null => (text.trim() ? centsFrom(text) : 0);

/** The organiser's item form. */
export interface ItemForm {
  id: string | null;
  name: string;
  about: string;
  price: string;
  stock: string;
  sizes: string;
  on_sale: boolean;
}

export const emptyItemForm = (): ItemForm => ({
  id: null,
  name: '',
  about: '',
  price: '',
  stock: '',
  sizes: '',
  on_sale: true
});

export const formFromItem = (i: MerchItem): ItemForm => ({
  id: i.id,
  name: i.name,
  about: i.about ?? '',
  price: (i.price_cents / 100).toFixed(2),
  stock: i.stock === null ? '' : String(i.stock),
  sizes: i.sizes.join(', '),
  on_sale: i.on_sale
});

const sizesFrom = (text: string) =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** Problems with the item form: label keys. */
export function itemProblems(f: ItemForm): string[] {
  const out: string[] = [];
  const name = f.name.trim();
  if (name.length < 2 || name.length > 60) out.push('comp_sale_item_name_bad');
  if (f.about.trim().length > 200) out.push('comp_sale_item_about_bad');
  const price = centsFrom(f.price);
  if (price === null || price < 100 || price > 1_000_000) out.push('comp_sale_item_price_bad');
  if (f.stock.trim() && !/^\d+$/.test(f.stock.trim())) out.push('comp_sale_item_stock_bad');
  else if (f.stock.trim() && Number(f.stock) > 10000) out.push('comp_sale_item_stock_bad');
  const sizes = sizesFrom(f.sizes);
  if (sizes.length > 8 || sizes.some((s) => s.length > 10)) out.push('comp_sale_item_sizes_bad');
  // EV-75: no card numbers in what buyers see.
  if (hasCardNumber(name) || hasCardNumber(f.about)) out.push('comp_card_number_refused');
  return out;
}

/** The item form in the database's shape. */
export const itemPayload = (f: ItemForm) => ({
  name: f.name.trim(),
  about: f.about.trim(),
  price_cents: centsFrom(f.price),
  stock: f.stock.trim() === '' ? null : Number(f.stock.trim()),
  sizes: sizesFrom(f.sizes),
  on_sale: f.on_sale
});

/** The reference of an event order in the page's hash (#M-2026-ABC234), or null. */
export function saleReferenceFromHash(hash: string): string | null {
  const v = decodeURIComponent(hash.replace(/^#/, '')).trim().toUpperCase();
  return /^M-\d{4}-[A-Z0-9]{6}$/.test(v) ? v : null;
}

/** What one line says: "2 × Rhino T-shirt (M)". */
export const lineText = (l: Pick<SaleLine, 'qty' | 'name' | 'size'>): string =>
  `${l.qty} × ${l.name}${l.size ? ` (${l.size})` : ''}`;

type Fetch = typeof fetch;

/** The shop service's card checkout for an order waiting (ADR-0027); throws with the error. */
export async function salesCheckout(
  token: string,
  reference: string,
  doFetch: Fetch = fetch
): Promise<string> {
  const res = await doFetch('/shop/sales/checkout', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ reference })
  });
  const out = (await res.json().catch(() => null)) as { url?: unknown; error?: unknown } | null;
  if (!res.ok) throw new Error(String(out?.error ?? res.status));
  const url = out?.url;
  if (typeof url !== 'string' || !/^(\/shop\/|https:\/\/)/.test(url)) throw new Error('bad link');
  return url;
}
