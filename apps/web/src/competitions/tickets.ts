// Event tickets (event builder EV-39, EV-41; migration 0284): the shapes the database returns, the
// organiser's ticket type form and the buyer's links kept on the phone. The database checks every
// rule again; this only helps people fill the forms in.

export type TicketKind = 'free' | 'paid' | 'complimentary';

export interface TicketType {
  id: string;
  name: string;
  kind: TicketKind;
  price_cents: number;
  early_price_cents: number | null;
  early_until: string | null;
  sales_end: string | null;
  capacity: number;
  max_per_order: number;
  allow_invoice: boolean;
  sponsorable: boolean;
  offer_hours?: number;
  open?: boolean;
  price_now: number;
  fee_now: number;
  left: number;
  sponsored_left: number;
  on_sale: boolean;
  /** A Follow ticket: for following the event from home, never entry (EV-FO-b3c). */
  follow?: boolean;
  /** The co-host it belongs to, null for the lead host (EV-PAY-c1, migration 0472). */
  host?: string | null;
  /** Who sells a paid ticket (EV-PAY-e2, migration 0514). */
  seller?: TicketSeller;
}

/**
 * The seller of a paid ticket (EV-78): the host that takes the money, or Robots For All on our own
 * events. Robots For All is always the platform.
 */
export interface TicketSeller {
  robots_for_all: boolean;
  name?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}

/** The seller's contact details, in the order they are shown; empty for Robots For All. */
export function sellerContacts(seller: TicketSeller): string[] {
  if (seller.robots_for_all) return [];
  return [seller.email, seller.phone, seller.address].filter(
    (x): x is string => typeof x === 'string' && x.trim() !== ''
  );
}

/** A host a ticket type can belong to, and why it can't charge (null: it can). */
export interface TicketHost {
  id: string;
  name: string;
  lead: boolean;
  charge_block: string | null;
}

/** Why the chosen host can't charge: the lead host's block unless a co-host is chosen. */
export function hostBlock(
  setup: Pick<TicketSetup, 'charge_block' | 'hosts'>,
  host: string
): string | null {
  const h = (setup.hosts ?? []).find((x) => x.id === host && !x.lead);
  return h ? h.charge_block : setup.charge_block;
}

export interface TicketSetup {
  name: string;
  official: boolean;
  types: TicketType[];
  charge_block: string | null;
  fee_paid_by: 'buyer' | 'organiser';
  /** The host's own booking fee per paid ticket, outside events only (EV-46, migration 0470). */
  host_fee_cents?: number;
  waiting: number;
  /** Following is on for the event (module event_follow, EV-71). */
  follow_on?: boolean;
  /** Following needs a Follow ticket (EV-FO-b3c, migration 0388). */
  follow_ticket?: boolean;
  /** The lead host and each joined co-host (EV-PAY-c1, migration 0472). */
  hosts?: TicketHost[];
}

export interface TicketOrder {
  reference: string;
  token?: string;
  competition: string;
  event: string;
  ticket: string;
  kind: TicketKind;
  seats: number;
  unit_cents: number;
  fee_cents: number;
  total_cents: number;
  pay_method: 'free' | 'card' | 'invoice' | 'complimentary' | 'sponsored' | 'cash' | 'card_machine';
  sponsor: boolean;
  status: 'awaiting_payment' | 'paid' | 'cancelled';
  created_at: string;
  expires_at: string | null;
  paid_at: string | null;
  buyer_name: string;
  email?: string;
  expired?: boolean;
  // EV-45 (migration 0287): seats not refunded, why a refund can't be asked for (null: it can),
  // the event's refund rule and the refunds so far.
  seats_held?: number;
  refund_block?: string | null;
  refund_rule?: RefundRule;
  refund_days?: number | null;
  refunds?: TicketRefund[];
  /** A paid order's seller (EV-PAY-e2, migration 0514); null for free orders. */
  seller?: TicketSeller | null;
}

export type RefundRule = 'none' | 'until_days' | 'before_start';

export interface TicketRefund {
  id?: string;
  reference?: string;
  seats: number;
  amount_cents: number;
  reason: 'event_cancelled' | 'change_of_mind' | 'organiser';
  method: 'provider' | 'eft' | 'cash' | 'card_machine' | 'none';
  status: 'pending' | 'done' | 'failed';
  created_at: string;
}

/** A co-host's totals on the lead host's dashboard (EV-PAY-c3): never its buyers or orders. */
export interface CohostTotals {
  organisation: string;
  name: string;
  joined: boolean;
  seats: number;
  money_in: number;
  refunded: number;
  refunds_pending: number;
}

/** A host's ticket dashboard (EV-49): its own tickets only on a co-hosted event (EV-PAY-c3). */
export interface TicketDashboard {
  name: string;
  /** The host whose sales these are. */
  host?: string;
  refund_rule: RefundRule;
  refund_days: number | null;
  types: {
    name: string;
    kind: TicketKind;
    capacity: number;
    sold: number;
    refunded: number;
    sponsored: number;
  }[];
  money: {
    card: number;
    link: number;
    invoice: number;
    cash: number;
    card_machine: number;
    refunded: number;
    refunds_pending: number;
    booking_fees: number;
    fees_by_buyer: number;
  };
  door_sales: number;
  door_seats: number;
  passes: number;
  arrived: number;
  refunds: TicketRefund[];
  /** The lead host's dashboard only: each co-host's totals. */
  cohosts?: CohostTotals[];
}

/** One line of the payout statement (EV-49): a sale or a refund. */
export interface PayoutLine {
  at: string;
  reference: string;
  line: 'sale' | 'refund';
  ticket: string;
  method: string;
  seats: number;
  gross_cents: number;
  fee_cents: number;
  fee_by: string;
  net_cents: number;
  status?: string;
}

/** R 1 234.50 style, from cents. */
export const rand = (cents: number): string =>
  `R ${(cents / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Cents from what was typed in rand (e.g. "45", "45.5", "45,50"); null when it isn't a price. */
export function centsFrom(text: string): number | null {
  const v = text.trim().replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

/** A date and time typed on the phone (datetime-local) as an ISO time; null when empty. */
export const isoFrom = (local: string): string | null =>
  local ? new Date(local).toISOString() : null;

/** An ISO time for a datetime-local field, in the phone's own time. */
export function localFrom(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export interface TypeForm {
  id: string | null;
  name: string;
  kind: TicketKind;
  price: string;
  early: string;
  earlyUntil: string;
  salesEnd: string;
  capacity: string;
  maxPerOrder: string;
  allowInvoice: boolean;
  sponsorable: boolean;
  offerHours: string;
  open: boolean;
  /** A Follow ticket (set apart from the other fields with set_follow_ticket). */
  follow: boolean;
}

export const emptyTypeForm = (): TypeForm => ({
  id: null,
  name: '',
  kind: 'free',
  price: '',
  early: '',
  earlyUntil: '',
  salesEnd: '',
  capacity: '50',
  maxPerOrder: '10',
  allowInvoice: false,
  sponsorable: false,
  offerHours: '24',
  open: true,
  follow: false
});

export const formFromType = (t: TicketType): TypeForm => ({
  id: t.id,
  name: t.name,
  kind: t.kind,
  price: t.kind === 'paid' ? String(t.price_cents / 100) : '',
  early: t.early_price_cents === null ? '' : String(t.early_price_cents / 100),
  earlyUntil: localFrom(t.early_until),
  salesEnd: localFrom(t.sales_end),
  capacity: String(t.capacity),
  maxPerOrder: String(t.max_per_order),
  allowInvoice: t.allow_invoice,
  sponsorable: t.sponsorable,
  offerHours: String(t.offer_hours ?? 24),
  open: t.open ?? true,
  follow: t.follow ?? false
});

const whole = (s: string, min: number, max: number) =>
  /^\d{1,6}$/.test(s.trim()) && Number(s) >= min && Number(s) <= max;

/** What's wrong with the form, as label keys (empty when it can be saved). */
export function typeProblems(f: TypeForm): string[] {
  const out: string[] = [];
  const name = f.name.trim();
  if (name.length < 2 || name.length > 60) out.push('comp_tkt_problem_name');
  if (!whole(f.capacity, 1, 100000)) out.push('comp_tkt_problem_capacity');
  if (!whole(f.maxPerOrder, 1, 500)) out.push('comp_tkt_problem_per_order');
  if (!whole(f.offerHours, 1, 168)) out.push('comp_tkt_problem_offer');
  if (f.kind === 'paid') {
    const price = centsFrom(f.price);
    if (price === null || price <= 0) out.push('comp_tkt_problem_price');
    if (f.early || f.earlyUntil) {
      const early = centsFrom(f.early);
      if (early === null || !f.earlyUntil || (price !== null && early >= price))
        out.push('comp_tkt_problem_early');
    }
  }
  return out;
}

/** The form as save_ticket_type wants it. */
export function typePayload(f: TypeForm): Record<string, unknown> {
  const paid = f.kind === 'paid';
  const early = paid && f.early ? centsFrom(f.early) : null;
  return {
    name: f.name.trim(),
    kind: f.kind,
    price_cents: paid ? (centsFrom(f.price) ?? 0) : 0,
    early_price_cents: early,
    early_until: early === null ? null : isoFrom(f.earlyUntil),
    sales_end: isoFrom(f.salesEnd),
    capacity: Number(f.capacity),
    max_per_order: Number(f.maxPerOrder),
    allow_invoice: paid && f.allowInvoice,
    sponsorable: paid && f.sponsorable,
    offer_hours: Number(f.offerHours),
    open: f.open
  };
}

// --- The buyer's links, kept on this phone (no account needed) ------------------------------

export interface KeptLink {
  reference: string;
  token: string;
}
const KEY = 'rfa-tickets';
const store = () => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

/** Ticket orders made on this phone, newest first (at most 20). */
export function keptLinks(): KeptLink[] {
  try {
    const v = JSON.parse(store()?.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v)
      ? v.filter(
          (x): x is KeptLink =>
            typeof x === 'object' &&
            x !== null &&
            typeof (x as KeptLink).reference === 'string' &&
            typeof (x as KeptLink).token === 'string'
        )
      : [];
  } catch {
    return [];
  }
}

export function keepLink(link: KeptLink): void {
  const rest = keptLinks().filter((x) => x.reference !== link.reference);
  try {
    store()?.setItem(KEY, JSON.stringify([link, ...rest].slice(0, 20)));
  } catch {
    // Private mode: the link in the address bar still works.
  }
}

/** The ticket page's address part: #T-2026-ABC234.<token>, or just the reference (token kept). */
export function linkFromHash(hash: string): KeptLink | null {
  const m = /^#?(T-\d{4}-[A-Z0-9]{6})(?:\.([0-9a-f]{32}))?$/.exec(hash.trim());
  if (!m?.[1]) return null;
  const token = m[2] ?? keptLinks().find((x) => x.reference === m[1])?.token;
  return token ? { reference: m[1], token } : null;
}

// --- Calls: the database through /db/ (signed out too), the shop service on /shop/ ----------

type Fetch = typeof fetch;

export class TicketError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** A database function through our /db/ proxy; with a token as the signed-in adult. */
export async function dbCall<T>(
  fn: string,
  args: Record<string, unknown>,
  token: string | null = null,
  doFetch: Fetch = fetch
): Promise<T> {
  const res = await doFetch(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(args)
  });
  const text = await res.text();
  const body = (text ? JSON.parse(text) : null) as unknown;
  if (!res.ok)
    throw new TicketError(
      String((body as { message?: unknown } | null)?.message ?? 'error'),
      res.status
    );
  return body as T;
}

/** The shop service (apps/shop): ticket orders, checkouts and the waiting list. */
export async function shopCall<T>(
  path: '/shop/tickets' | '/shop/tickets/checkout' | '/shop/tickets/waitlist',
  body: Record<string, unknown>,
  token: string | null = null,
  doFetch: Fetch = fetch
): Promise<T> {
  const res = await doFetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  const out = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new TicketError(String(out?.error ?? 'error'), res.status);
  if (typeof out?.url === 'string' && !/^(\/shop\/|https:\/\/)/.test(out.url))
    throw new TicketError('bad link', 502);
  return out as T;
}

// --- Waiting-list places kept on this phone ----------------------------------------------------

export interface KeptPlace {
  id: string;
  token: string;
  type: string;
}
const PLACES = 'rfa-waitlist';

export function keptPlaces(): KeptPlace[] {
  try {
    const v = JSON.parse(store()?.getItem(PLACES) ?? '[]') as unknown;
    return Array.isArray(v)
      ? v.filter(
          (x): x is KeptPlace =>
            typeof x === 'object' &&
            x !== null &&
            typeof (x as KeptPlace).id === 'string' &&
            typeof (x as KeptPlace).token === 'string' &&
            typeof (x as KeptPlace).type === 'string'
        )
      : [];
  } catch {
    return [];
  }
}

export function keepPlace(p: KeptPlace | null, drop?: string): void {
  const rest = keptPlaces().filter((x) => x.id !== (p?.id ?? drop));
  try {
    store()?.setItem(PLACES, JSON.stringify(p ? [p, ...rest].slice(0, 20) : rest));
  } catch {
    // Private mode: nothing kept.
  }
}

export interface WaitPlace {
  type: string;
  competition: string;
  event: string;
  ticket: string;
  seats: number;
  ahead: number;
  offer_until: string | null;
  done: boolean;
}

// --- Refunds, transfers and the payout statement (EV-45, EV-49; migration 0287) -------------

/** A transferred ticket's link: /competitions/ticket/#transfer.<id>.<token>. */
export interface TransferLink {
  id: string;
  token: string;
}

export function transferFromHash(hash: string): TransferLink | null {
  const m =
    /^#?transfer\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{32})$/.exec(
      hash.trim()
    );
  return m?.[1] && m[2] ? { id: m[1], token: m[2] } : null;
}

export const transferLink = (origin: string, x: TransferLink): string =>
  `${origin}/competitions/ticket/#transfer.${x.id}.${x.token}`;

/** Money from cents for a spreadsheet: 1234.50, minus for refunds. */
const amount = (cents: number) => (cents / 100).toFixed(2);

export const PAYOUT_COLUMNS = [
  'date',
  'reference',
  'line',
  'ticket',
  'method',
  'seats',
  'gross',
  'booking_fee',
  'fee_by',
  'net',
  'status'
];

/** The payout statement as CSV rows, header first, with totals at the end. */
export function payoutRows(lines: PayoutLine[]): string[][] {
  const rows = lines.map((l) => [
    l.at.slice(0, 10),
    l.reference,
    l.line,
    l.ticket,
    l.method,
    String(l.seats),
    amount(l.gross_cents),
    amount(l.fee_cents),
    l.fee_by,
    amount(l.net_cents),
    l.status ?? ''
  ]);
  const sum = (k: 'gross_cents' | 'fee_cents' | 'net_cents') =>
    amount(lines.reduce((n, l) => n + l[k], 0));
  return [
    PAYOUT_COLUMNS,
    ...rows,
    ['', '', 'total', '', '', '', sum('gross_cents'), sum('fee_cents'), '', sum('net_cents'), '']
  ];
}

/** The seats a buyer can choose from for a refund: 1 to what they still hold. */
export const seatChoices = (held: number): number[] =>
  Array.from({ length: Math.max(0, held) }, (_, i) => i + 1);
