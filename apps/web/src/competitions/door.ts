// Event builder EV-43, EV-44 (migration 0286): the door phone's sales and cash entries. Every sale
// and cash entry gets the phone's own id and goes into an outbox kept on the phone first, so
// nothing is lost without signal; the outbox is sent whenever there is signal, and the database
// keeps each one once however often it arrives.

export type DoorMethod = 'free' | 'cash' | 'card_machine';

export interface DoorSale {
  client_id: string;
  type: string;
  seats: number;
  method: DoorMethod;
  desk: string;
  at: string;
  name?: string;
  email?: string;
  note?: string;
  /** Recorded while the phone had no signal: kept even if the seats ran out meanwhile. */
  offline?: boolean;
  /** The co-host the desk sells for; left out, the lead host (EV-PAY-c2, migration 0475). */
  host?: string;
}

export interface CashEntry {
  client_id: string;
  desk: string;
  kind: 'float' | 'in' | 'out';
  amount_cents: number;
  note?: string;
  at: string;
  /** The co-host the desk sells for; left out, the lead host (EV-PAY-c2). */
  host?: string;
}

/** A host a door desk can sell for (EV-PAY-c2, migration 0475). */
export interface DoorHost {
  id: string;
  name: string;
  lead: boolean;
}

/** A desk made on this event, and its host (null: the lead host). */
export interface DoorDesk {
  desk: string;
  host: string | null;
}

/**
 * The host a desk sells for: a desk already made keeps its own; a new desk takes the chosen one
 * ('' or the lead host's id is the lead host). Returns null for the lead host.
 */
export function deskHost(
  hosts: readonly DoorHost[],
  desks: readonly DoorDesk[],
  desk: string,
  chosen: string
): string | null {
  const made = desks.find((d) => d.desk === desk.trim());
  if (made) return made.host;
  const h = hosts.find((x) => x.id === chosen && !x.lead);
  return h ? h.id : null;
}

/** The ticket types a desk of this host sells (each type belongs to one host, EV-PAY-c1). */
export const typesForHost = <T extends { host?: string | null }>(
  types: readonly T[],
  host: string | null
): T[] => types.filter((x) => (x.host ?? null) === host);

/** One answer from record_door_sales: the order, or why it was refused. */
export interface SaleResult {
  client_id: string;
  reference?: string;
  token?: string;
  ticket?: string;
  seats?: number;
  total_cents?: number;
  pay_method?: string;
  over_capacity?: boolean;
  passes?: { pass: string; secret: string; seat?: number; ticket?: string }[];
  error?: string;
}

export interface CashupFigures {
  tickets: number;
  free_tickets: number;
  cash_cents: number;
  cash_sales: number;
  card_machine_cents: number;
  card_machine_sales: number;
  link_cents: number;
  link_sales: number;
  float_cents: number;
  in_cents: number;
  out_cents: number;
  /** Refunds paid at this desk (EV-45, migration 0287): cash comes out of the box. */
  cash_refund_cents?: number;
  card_machine_refund_cents?: number;
  refunds?: number;
  expected_cash_cents: number;
}

export interface Cashup {
  desk: string;
  day: string;
  /** The desk's host's name (EV-PAY-c2, migration 0475). */
  host?: string | null;
  seller?: string;
  figures: CashupFigures;
  cashup: {
    counted_cents: number;
    expected_cents: number;
    explanation: string | null;
    closed_at: string;
  } | null;
}

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SALES = 'rfa-door-sales';
const CASH = 'rfa-door-cash';
const DESK = 'rfa-door-desk';

function read<T>(store: Store | undefined, key: string, comp: string): T[] {
  try {
    const all = JSON.parse(store?.getItem(key) ?? '{}') as Record<string, unknown>;
    const v = all[comp];
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

function write<T>(store: Store | undefined, key: string, comp: string, items: T[]): void {
  try {
    const all = JSON.parse(store?.getItem(key) ?? '{}') as Record<string, unknown>;
    const rest = Object.fromEntries(Object.entries(all).filter(([k]) => k !== comp));
    store?.setItem(key, JSON.stringify(items.length ? { ...rest, [comp]: items } : rest));
  } catch {
    // Private mode or a full phone: the sale is still sent now if there is signal.
  }
}

export const pendingSales = (store: Store | undefined, comp: string) =>
  read<DoorSale>(store, SALES, comp);
export const pendingCash = (store: Store | undefined, comp: string) =>
  read<CashEntry>(store, CASH, comp);

export function queueSale(store: Store | undefined, comp: string, sale: DoorSale): void {
  write(store, SALES, comp, [...pendingSales(store, comp), sale]);
}
export function queueCash(store: Store | undefined, comp: string, entry: CashEntry): void {
  write(store, CASH, comp, [...pendingCash(store, comp), entry]);
}

/** Takes answered sales (kept or refused) out of the outbox; returns those still waiting. */
export function settleSales(
  store: Store | undefined,
  comp: string,
  answered: readonly string[]
): DoorSale[] {
  const left = pendingSales(store, comp).filter((s) => !answered.includes(s.client_id));
  write(store, SALES, comp, left);
  return left;
}
export function settleCash(store: Store | undefined, comp: string, done: string): CashEntry[] {
  const left = pendingCash(store, comp).filter((e) => e.client_id !== done);
  write(store, CASH, comp, left);
  return left;
}

/** Sales waiting in the outbox are sent as made offline (the seats may have run out meanwhile). */
export const asOffline = (sales: readonly DoorSale[]): DoorSale[] =>
  sales.map((s) => ({ ...s, offline: true }));

export function savedDesk(store: Store | undefined): string {
  try {
    return (store?.getItem(DESK) ?? '').slice(0, 40);
  } catch {
    return '';
  }
}
export function saveDesk(store: Store | undefined, desk: string): void {
  try {
    store?.setItem(DESK, desk.trim().slice(0, 40));
  } catch {
    // Not kept: asked again next time.
  }
}

/** The order's own ticket page, which the buyer opens on their phone to pay (pay by link). */
export const payLink = (origin: string, reference: string, token: string): string =>
  `${origin}/competitions/ticket/#${reference}.${token}`;

/** Cash counted against what the box should hold, in cents (negative: short). */
export const difference = (counted: number, figures: CashupFigures): number =>
  counted - figures.expected_cash_cents;

/** A fresh id for a sale or cash entry. */
export const newId = (): string => crypto.randomUUID();
