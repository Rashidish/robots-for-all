// Kit store KS-b2 (spec KS-2, KS-3, KS-4): checkout and orders as the database keeps them
// (create_order, order_view, my_orders; migration 0129). The page checks the address the way the
// database does, so the adult sees what to fix before anything is sent; the database checks again.
import type { QuoteLine } from './quote';

export const PROVINCES = ['EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC'] as const;
export type PayMethod = 'card' | 'eft' | 'po';
export type OrderStatus = 'awaiting_payment' | 'paid' | 'cancelled';
/** Where a paid order is on its way (KS-c1, migration 0463). */
export type OrderStage =
  'awaiting_payment' | 'cancelled' | 'to_send' | 'with_partner' | 'on_the_way' | 'delivered';
/** The words for an order's step: its status until it is paid, then where it is on its way. */
export const stageKey = (status: OrderStatus, stage: OrderStage | null | undefined): string =>
  status === 'paid' && stage && stage !== 'awaiting_payment' && stage !== 'cancelled'
    ? `order_stage_${stage}`
    : `order_status_${status}`;

export interface ShipTo {
  name: string;
  line1: string;
  line2: string;
  town: string;
  province: string;
  postal_code: string;
  phone: string;
}

export interface Order {
  reference: string;
  quote_reference: string | null;
  created_at: string;
  status: OrderStatus;
  pay_method: PayMethod;
  po_number: string | null;
  lines: QuoteLine[];
  subtotal_cents: number;
  vat_cents: number;
  delivery_cents: number;
  total_cents: number;
  vat_percent: number;
  seller: {
    company_name: string | null;
    company_address: string | null;
    company_email: string | null;
    vat_number: string | null;
    bank_details: string | null;
    delivery_days: string | null;
  };
  ship_to: Partial<ShipTo> | null;
  paid_at: string | null;
  payment: 'pending' | 'succeeded' | 'failed' | null;
  /** KS-c1: where it is on its way, and the carrier's tracking number once it is sent. */
  stage?: OrderStage;
  carrier?: string | null;
  tracking_number?: string | null;
  /** KS-d2: the school a sponsor paid for (its address is not shown to the sponsor). */
  sponsored_school?: string | null;
  sponsor_anonymous?: boolean;
}

export const emptyAddress = (): ShipTo => ({
  name: '',
  line1: '',
  line2: '',
  town: '',
  province: '',
  postal_code: '',
  phone: ''
});

/** The fields to fix, as word keys (checkout_fix_…); empty when the address is fine. */
export function addressProblems(a: ShipTo): string[] {
  const out: string[] = [];
  const long = Object.values(a).some((v) => v.trim().length > 120);
  if (!a.name.trim() || !a.line1.trim() || !a.town.trim() || long) out.push('checkout_fix_address');
  if (!(PROVINCES as readonly string[]).includes(a.province)) out.push('checkout_fix_province');
  if (!/^\d{4}$/.test(a.postal_code.trim())) out.push('checkout_fix_postal');
  if (!/^(\+27|0)\d{9}$/.test(a.phone.replace(/[ ()-]/g, ''))) out.push('checkout_fix_phone');
  return out;
}

/** The address trimmed, with empty fields left out (what create_order takes). */
export function cleanAddress(a: ShipTo): Partial<ShipTo> {
  return Object.fromEntries(
    Object.entries(a)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v !== '')
  );
}

/** A purchase order number as the database takes it. */
export const goodPoNumber = (s: string) => /^[A-Za-z0-9 ./_-]{1,40}$/.test(s.trim());

/** /store/order/#O-2026-7KQ4MZ → the reference, or null. */
export function orderFromHash(hash: string): string | null {
  const m = /^#(O-\d{4}-[A-HJ-NP-Z2-9]{6})$/i.exec(hash.trim());
  return m?.[1] ? m[1].toUpperCase() : null;
}

/** /store/checkout/#quote=Q-2026-7KQ4MZ → the quote to order, or null (then the cart). */
export function quoteFromHash(hash: string): string | null {
  const m = /^#quote=(Q-\d{4}-[A-HJ-NP-Z2-9]{6})$/i.exec(hash.trim());
  return m?.[1] ? m[1].toUpperCase() : null;
}

/** What the adult can do with the order now. */
export function nextStep(
  o: Pick<Order, 'status' | 'pay_method'>
): 'pay_card' | 'pay_eft' | 'pay_po' | 'none' {
  if (o.status !== 'awaiting_payment') return 'none';
  return o.pay_method === 'card' ? 'pay_card' : o.pay_method === 'eft' ? 'pay_eft' : 'pay_po';
}

type Fetch = typeof fetch;

/** Asks the shop service for the card checkout link (ADR-0027); throws with the status. */
export async function cardCheckout(doFetch: Fetch, token: string, reference: string) {
  const res = await doFetch('/shop/checkout', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ reference })
  });
  if (!res.ok) throw new Error(String(res.status));
  const { url } = (await res.json()) as { url?: unknown };
  if (typeof url !== 'string' || !/^(\/shop\/|https:\/\/)/.test(url)) throw new Error('bad link');
  return url;
}
