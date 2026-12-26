// Event builder EV-47 (migrations 0288 to 0290): the organiser's event services on
// /competitions/services/?c=<id>. The organiser chooses items and perhaps a package, sees the
// total (worked out here as the database does, and again by the database when ordering), and
// orders by invoice or by card through the shop service.
import {
  type PriceBasis,
  quote,
  type Quote,
  SERVICE_ITEMS
} from '../../../../packages/events/src/services';

export interface MenuItem {
  id: string;
  kind: 'service' | 'block';
  module: string | null;
  basis: PriceBasis;
  price_cents: number | null;
  allowed: boolean;
  /**
   * A foundation's event only (EV-63): how its licence covers the item; 'none' items are hidden.
   * Null or missing for everyone else.
   */
  licence?: 'included' | 'per_event' | 'none' | null;
  /** On a co-hosted event (EV-74): another host has switched this item on and pays for it. */
  taken?: boolean;
}

export interface MenuPackage {
  id: string;
  name: string;
  price_cents: number | null;
  items: string[];
}

export interface ServicesOrder {
  reference: string;
  package: string | null;
  lines: { id: string; cents: number; included: boolean }[];
  participants: number;
  tickets: number;
  total_cents: number;
  method: 'none' | 'invoice' | 'card' | 'monthly';
  status: 'awaiting_payment' | 'paid' | 'cancelled';
  sponsor: string | null;
  created_at: string;
  paid_at: string | null;
  /** Our invoice for an order by invoice (EV-79): due after the host's payment terms. */
  invoice?: {
    number: string;
    issued_on: string;
    due_on: string;
    status: 'open' | 'paid' | 'void';
    overdue: boolean;
  } | null;
}

export interface ServicesMenu {
  priced: boolean;
  organiser: string;
  discount_bp: number;
  sponsor: string | null;
  /** A foundation's event (EV-65): the order may go on its monthly invoice. */
  monthly?: boolean;
  /** EV-79: what this host may still put on invoice (null: no credit limit). */
  invoice_left_cents?: number | null;
  items: MenuItem[];
  packages: MenuPackage[];
  order: ServicesOrder | null;
  /** A co-host ordering for itself (EV-74): its organisation; missing for the lead host. */
  host?: { organisation: string; name: string; joined: boolean };
}

/** A starter as the page gives it (EV-53): the cart it begins with. */
export interface StarterCard {
  id: string;
  title: string;
  about: string;
  items: string[];
}

/** Every item's words key: comp_svc_item_<id> (a test checks each one exists). */
export const itemKey = (id: string): string => `comp_svc_item_${id}`;
export const ITEM_IDS: readonly string[] = SERVICE_ITEMS.map((s) => s.id);

/** The total for what is chosen now: nothing while the event is not priced. */
export function currentQuote(
  menu: ServicesMenu,
  chosen: readonly string[],
  pkg: string | null,
  participants: number,
  tickets: number
): Quote & { to_pay_cents: number } {
  const p = menu.packages.find((k) => k.id === pkg) ?? null;
  const q = quote(
    chosen.filter((id) => menu.items.some((i) => i.id === id && i.allowed)),
    menu.priced ? menu.items : [],
    { participants, tickets },
    menu.priced && p ? p : p ? { items: p.items, price_cents: null } : null,
    menu.priced ? menu.discount_bp : 0
  );
  return { ...q, to_pay_cents: menu.sponsor ? 0 : q.total_cents };
}

/** The reference of a services order in the page's hash (#S-2026-ABC234), or null. */
export function referenceFromHash(hash: string): string | null {
  const v = decodeURIComponent(hash.replace(/^#/, '')).trim().toUpperCase();
  return /^S-\d{4}-[A-Z0-9]{6}$/.test(v) ? v : null;
}

type Fetch = typeof fetch;

/** The shop service's card checkout for an order waiting (ADR-0027); throws with the status. */
export async function servicesCheckout(
  token: string,
  reference: string,
  doFetch: Fetch = fetch
): Promise<string> {
  const res = await doFetch('/shop/services/checkout', {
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
