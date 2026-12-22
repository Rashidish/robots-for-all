// Event services (event builder EV-47, EV-50; migration 0288): every event function offered to
// organisers is a priced item with its own switch in the back office. The items are every block
// in the library plus the services around them (tickets, door sales, QR check-in, the big
// screen). Prices start empty: the owner sets them in the back office, and until the
// event_services_pricing module is switched on every item is free. The database holds the same
// list (a test checks it) and works out every total again.
import { LIBRARY, type BlockUser } from './blocks';

/**
 * Services that are not blocks, each with the module that switches it (EV-50), if any, who uses
 * its screens and whether it comes before the day or on it (EV-56).
 */
export const SERVICES: readonly {
  id: string;
  module: string | null;
  uses: readonly BlockUser[];
  before: boolean;
}[] = [
  { id: 'qr_check_in', module: 'event_checkin_qr', uses: ['desk'], before: false },
  { id: 'tickets', module: 'event_tickets', uses: ['organiser'], before: true },
  { id: 'door_sales', module: 'event_door_sales', uses: ['desk'], before: false },
  { id: 'big_screen', module: null, uses: ['big_screen'], before: false },
  // EV-71: the Follow page for families and fans away from the venue (EV-FO, migration 0356).
  { id: 'follow', module: 'event_follow', uses: ['organiser'], before: false }
];

/** Every priced item: the services, then each block in the library once. */
export const SERVICE_ITEMS: readonly {
  id: string;
  kind: 'service' | 'block';
  module: string | null;
}[] = [
  ...SERVICES.map((s) => ({ id: s.id, kind: 'service' as const, module: s.module })),
  ...[...new Set(LIBRARY.map((b) => b.id))].map((id) => ({
    id,
    kind: 'block' as const,
    module: LIBRARY.find((b) => b.id === id && b.module)?.module ?? null
  }))
];

export const PRICE_BASES = ['free', 'per_event', 'per_participant', 'per_ticket'] as const;
export type PriceBasis = (typeof PRICE_BASES)[number];

/** Kinds of organiser a discount is set for (ticket_organiser() in the database). */
export const ORGANISER_KINDS = [
  'official',
  'school',
  'club',
  'family',
  'foundation',
  'organiser'
] as const;
export type OrganiserKind = (typeof ORGANISER_KINDS)[number];

export interface PricedItem {
  id: string;
  basis: PriceBasis;
  price_cents: number | null;
}

export interface Quantities {
  participants: number;
  tickets: number;
}

/** One item's cost for an event of this size (free, or not priced yet: 0). */
export function itemCents(item: PricedItem, q: Quantities): number {
  if (item.basis === 'free' || item.price_cents === null) return 0;
  if (item.basis === 'per_event') return item.price_cents;
  if (item.basis === 'per_participant') return item.price_cents * Math.max(0, q.participants);
  return item.price_cents * Math.max(0, q.tickets);
}

export interface Quote {
  lines: { id: string; cents: number; included: boolean }[];
  package_cents: number;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
}

/**
 * The total for the chosen items: items in the chosen package cost nothing on their own (the
 * package has its own price); the discount (basis points) comes off the rest and the package.
 * Rounded down to the cent, the same as the database.
 */
export function quote(
  chosen: readonly string[],
  prices: readonly PricedItem[],
  q: Quantities,
  pkg: { items: readonly string[]; price_cents: number | null } | null,
  discountBp: number
): Quote {
  const byId = new Map(prices.map((p) => [p.id, p]));
  const lines = [...new Set(chosen)].map((id) => {
    const included = pkg?.items.includes(id) ?? false;
    const p = byId.get(id);
    return { id, included, cents: included || !p ? 0 : itemCents(p, q) };
  });
  const packageCents = pkg?.price_cents ?? 0;
  const subtotal = packageCents + lines.reduce((n, l) => n + l.cents, 0);
  const discount = Math.floor((subtotal * Math.min(10000, Math.max(0, discountBp))) / 10000);
  return {
    lines,
    package_cents: packageCents,
    subtotal_cents: subtotal,
    discount_cents: discount,
    total_cents: subtotal - discount
  };
}
