// Competitions → Event services (event builder EV-47; migrations 0288, 0289): the words and form
// parsing for the price list, packages and discounts. Prices start empty (free); only the owner
// sets them, and nothing is charged until the event_services_pricing module is on.
import { PRICE_BASES, type PriceBasis } from '../../../../packages/events/src/services';
import { randToCents } from './kits';

export const BASIS_LABELS: Record<PriceBasis, string> = {
  free: 'Free',
  per_event: 'Per event',
  per_participant: 'Per participant',
  per_ticket: 'Per ticket sold'
};

/** Kinds of organiser a discount is set for (our own events are never priced). */
export const DISCOUNT_KINDS = [
  ['school', 'Schools'],
  ['club', 'Clubs'],
  ['family', 'Families'],
  ['foundation', 'Foundations'],
  ['organiser', 'Event organisers']
] as const;

/** Item ids as words, e.g. "qr_check_in" → "Qr check in" (the page shows the id too). */
export const itemName = (id: string): string =>
  (id.charAt(0).toUpperCase() + id.slice(1)).replace(/_/g, ' ');

export type PriceForm =
  { ok: true; basis: PriceBasis; cents: number | null } | { ok: false; error: string };

/** A price from the form: a basis and an amount in rand (none for free). */
export function parsePrice(basis: string, rand: string): PriceForm {
  if (!(PRICE_BASES as readonly string[]).includes(basis))
    return { ok: false, error: 'Choose how the item is priced.' };
  const b = basis as PriceBasis;
  if (b === 'free') return { ok: true, basis: b, cents: null };
  const cents = randToCents(rand);
  if (cents === null || cents > 100_000_000)
    return { ok: false, error: 'Write the price in rand, e.g. 50 or 12.50.' };
  return { ok: true, basis: b, cents };
}

/** A discount from the form: a percentage from 0 to 100 as basis points; empty removes it. */
export function parseDiscount(text: string): { ok: true; bp: number | null } | { ok: false } {
  const t = text.trim().replace(',', '.').replace(/%$/, '');
  if (t === '') return { ok: true, bp: null };
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { ok: false };
  const bp = Math.round(Number(t) * 100);
  return bp <= 10_000 ? { ok: true, bp } : { ok: false };
}

/** A package id from its name, e.g. "Starter pack" → "starter_pack". */
export function packageId(name: string): string | null {
  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return /^[a-z][a-z0-9_]{1,39}$/.test(id) ? id : null;
}

/**
 * Who an item's own price is for (EV-FO-b3b, migration 0387), from the form's choice:
 * "kind:<kind of organiser>" or "org:<organisation id>".
 */
export function parsePriceFor(
  value: string
): { ok: true; organiser: string | null; org: string | null } | { ok: false } {
  const [what, id = ''] = value.split(':', 2);
  if (what === 'kind' && DISCOUNT_KINDS.some(([k]) => k === id))
    return { ok: true, organiser: id, org: null };
  if (what === 'org' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))
    return { ok: true, organiser: null, org: id };
  return { ok: false };
}
