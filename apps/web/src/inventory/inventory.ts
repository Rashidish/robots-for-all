// Inventory (docs/specs/inventory.md IN-1, IN-3, IN-4, IN-10, IN-11; IN-a2): the page's logic.
// The last list seen is kept on the phone for each adult and organisation, so the page opens
// offline; counts made offline wait in the adult's own outbox and are sent when a connection
// returns, each with the time the phone last saw the item (the server keeps the lower quantity
// and flags the item when it changed since; migration 0243). Nothing here names a learner.

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const CACHE_KEY = 'rfa-inventory';
export const OUTBOX_KEY = 'rfa-inventory-outbox';
/** The organisations and classes seen last time on this phone: { user, orgs, classes }. */
export const ORGS_KEY = 'rfa-inventory-orgs';

export const KINDS = ['kit', 'part', 'consumable', 'tool'] as const;
export type Kind = (typeof KINDS)[number];
export const CONDITIONS = ['good', 'worn', 'broken'] as const;
export const SOURCES = ['bought', 'sponsored', 'donated', 'made'] as const;
/** The care check (board care BC-7): a board's anti-static bag, case and battery holder. */
export const CARE_STATES = ['ok', 'missing', 'damaged'] as const;
export type CareState = (typeof CARE_STATES)[number];
export const CARE_THINGS = ['care_bag', 'care_case', 'care_battery'] as const;
/** Why a broken item broke, so we learn what breaks boards (counts only, in reports). */
export const BROKEN_REASONS = [
  'short',
  'power',
  'static',
  'dropped',
  'water',
  'cable',
  'unknown'
] as const;
/** Catalogue parts that are boards: they get the care check, like kits. */
export const BOARD_PARTS = [
  'microbit',
  'raspberry-pi-pico',
  'esp-devkit',
  'motor-driver',
  'edge-breakout'
];
/** Kits and boards get the care check (bag, case, battery holder). */
export const needsCare = (i: { kind: string; part: string | null }): boolean =>
  i.kind === 'kit' || (i.part !== null && BOARD_PARTS.includes(i.part));
export const MAX_QUANTITY = 100_000;
export const MAX_PLACE = 40;
export const MAX_NAME = 60;

export interface KitPart {
  part: string;
  expected: number;
  missing: number;
}

export interface Item {
  id: string;
  class_id: string | null;
  kind: Kind;
  part: string | null;
  name: string | null;
  quantity: number;
  place: string | null;
  condition: (typeof CONDITIONS)[number];
  source: (typeof SOURCES)[number] | null;
  reorder_level: number | null;
  flagged: boolean;
  updated_at: string;
  kit_parts: KitPart[];
  may_change: boolean;
  /** The care check (BC-7); missing in lists kept from before it. */
  care_bag?: CareState | null;
  care_case?: CareState | null;
  care_battery?: CareState | null;
  broken_reason?: (typeof BROKEN_REASONS)[number] | null;
  /** Tools (IN-5): adult-only, and who has them now; missing in lists kept from before. */
  adult_only?: boolean;
  signouts?: Signout[];
  /** A foundation's centre the item is at (IN-4a); a class's item is at its class's centre. */
  centre_id?: string | null;
}

/** A tool signed out to an adult or a class (IN-5), not yet back. */
export interface Signout {
  id: string;
  out_to: string;
  class: boolean;
  quantity: number;
  out_at: string;
  due_on: string;
  overdue: boolean;
}

export interface Alert {
  id: number;
  item_id: string;
  quantity: number;
  reorder_level: number;
  at: string;
}

export interface Centre {
  id: string;
  name: string;
}

export interface Listing {
  admin: boolean;
  items: Item[];
  alerts: Alert[];
  /** Tools are switched on (inventory.tools); missing in lists kept from before. */
  tools?: boolean;
  /** A foundation's centres (IN-4a); empty for others, missing in lists kept from before. */
  centres?: Centre[];
  overdue?: { id: string; item_id: string; out_to: string; quantity: number; due_on: string }[];
  stocktake: { id: string; started_at: string; finished_at: string | null; counted: number } | null;
}

// --- The list kept on the phone ---------------------------------------------------------------

type Cache = Record<string, Record<string, { listing: Listing; at: string }>>;

function readJson<T extends object>(store: Store | null, key: string): T {
  try {
    const raw: unknown = JSON.parse(store?.getItem(key) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as T) : ({} as T);
  } catch {
    return {} as T;
  }
}

function writeJson(store: Store | null, key: string, value: unknown): void {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full: the page works while it is open.
  }
}

/** Keeps the list just fetched, for this adult and organisation only. */
export function cacheListing(
  store: Store | null,
  user: string,
  org: string,
  listing: Listing,
  at: string
): void {
  const cache = readJson<Cache>(store, CACHE_KEY);
  (cache[user] ??= {})[org] = { listing, at };
  writeJson(store, CACHE_KEY, cache);
}

/** The list last fetched on this phone, or null. */
export function cachedListing(
  store: Store | null,
  user: string,
  org: string
): { listing: Listing; at: string } | null {
  const hit = readJson<Cache>(store, CACHE_KEY)[user]?.[org];
  return hit && Array.isArray(hit.listing?.items) ? hit : null;
}

// --- Counts waiting to be sent ---------------------------------------------------------------

export interface PendingCount {
  item: string;
  org: string;
  quantity: number;
  /** When the phone last saw the item (its updated_at then). */
  seen: string;
  stocktake: string | null;
}

type Outbox = Record<string, Record<string, Omit<PendingCount, 'item'>>>;

const goodQuantity = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_QUANTITY;

/** Waits a count; a later count of the same item replaces it, keeping when it was first seen. */
export function queueCount(
  store: Store | null,
  user: string,
  org: string,
  item: Pick<Item, 'id' | 'updated_at'>,
  quantity: number,
  stocktake: string | null = null
): void {
  if (!goodQuantity(quantity)) return;
  const box = readJson<Outbox>(store, OUTBOX_KEY);
  const mine = (box[user] ??= {});
  const seen = mine[item.id]?.seen ?? item.updated_at;
  mine[item.id] = { org, quantity, seen, stocktake };
  writeJson(store, OUTBOX_KEY, box);
}

/** This adult's counts still waiting, for one organisation or all. */
export function pendingCounts(store: Store | null, user: string, org?: string): PendingCount[] {
  return Object.entries(readJson<Outbox>(store, OUTBOX_KEY)[user] ?? {})
    .filter(([, v]) => goodQuantity(v?.quantity) && typeof v.seen === 'string')
    .filter(([, v]) => org === undefined || v.org === org)
    .map(([item, v]) => ({ item, ...v }));
}

function forget(store: Store | null, user: string, p: PendingCount): void {
  const box = readJson<Outbox>(store, OUTBOX_KEY);
  const now = box[user]?.[p.item];
  // A newer count made while this one was sending stays.
  if (!now || now.quantity !== p.quantity) return;
  delete box[user]?.[p.item];
  writeJson(store, OUTBOX_KEY, box);
}

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export interface Sent {
  sent: number;
  left: number;
  flagged: number;
  /** The server refused for good (switched off, or the item is gone): dropped from the outbox. */
  dropped: number;
}

/**
 * Sends this adult's waiting counts. Stops at the first network failure (still offline); a
 * count the server refuses (item removed, no longer allowed) is dropped so it can't block the rest.
 */
export async function sendCounts(store: Store | null, user: string, rpc: Rpc): Promise<Sent> {
  const waiting = pendingCounts(store, user);
  const out: Sent = { sent: 0, left: waiting.length, flagged: 0, dropped: 0 };
  for (const p of waiting) {
    let reply: unknown;
    try {
      reply = await rpc('inventory_count', {
        p_item: p.item,
        p_quantity: p.quantity,
        p_seen: p.seen,
        p_stocktake: p.stocktake
      });
    } catch (err) {
      const status = (err as { status?: unknown }).status;
      if (typeof status === 'number' && status >= 400 && status < 500 && status !== 401) {
        forget(store, user, p);
        out.dropped += 1;
        out.left -= 1;
        continue;
      }
      break;
    }
    forget(store, user, p);
    out.sent += 1;
    out.left -= 1;
    if ((reply as { flagged?: unknown } | null)?.flagged === true) out.flagged += 1;
  }
  return out;
}

/** The list as the phone shows it: waiting counts in place of the last quantities seen. */
export function withPending(listing: Listing, pending: PendingCount[]): Listing {
  const by = new Map(pending.map((p) => [p.item, p.quantity]));
  return {
    ...listing,
    items: listing.items.map((i) => (by.has(i.id) ? { ...i, quantity: by.get(i.id) ?? 0 } : i))
  };
}

// --- Showing items --------------------------------------------------------------------------

/** The item's name: its own name, else the catalogue part's name, else the part id. */
export const itemName = (item: Pick<Item, 'name' | 'part'>, partName: (id: string) => string) =>
  item.name ?? (item.part ? partName(item.part) : '');

/** A consumable at or below its reorder level. */
export const isLow = (item: Pick<Item, 'kind' | 'quantity' | 'reorder_level'>) =>
  item.kind === 'consumable' && item.reorder_level !== null && item.quantity <= item.reorder_level;

/** A kit's parts that are missing, with how many. */
export const missingParts = (item: Pick<Item, 'kit_parts'>) =>
  item.kit_parts.filter((p) => p.missing > 0);

/** How many of a tool are in the cupboard (not signed out). */
export const toolsIn = (item: Pick<Item, 'quantity' | 'signouts'>) =>
  item.quantity - (item.signouts ?? []).reduce((n, s) => n + s.quantity, 0);

// --- Centres (IN-4a) ------------------------------------------------------------------------

/** The page's centre filter: every item, those at one centre, or those at none. */
export const ALL_CENTRES = '';
export const NO_CENTRE = '-';

/** The items at the chosen centre (ALL_CENTRES, NO_CENTRE or a centre id). */
export const atCentre = <T extends Pick<Item, 'centre_id'>>(items: T[], centre: string): T[] =>
  centre === ALL_CENTRES
    ? items
    : items.filter((i) => (i.centre_id ?? NO_CENTRE) === (centre || NO_CENTRE));

export interface CentreTotal {
  /** A centre id, or NO_CENTRE for items at none. */
  centre: string;
  name: string;
  items: number;
  /** How many of each kind there are (quantities added up). */
  quantity: Record<Kind, number>;
  low: number;
}

/**
 * Each centre's totals, in the centres' order, then the items at no centre (only when there are
 * some); a centre with nothing yet shows with zeros so the admin sees it is empty.
 */
export function centreTotals(
  items: Pick<Item, 'centre_id' | 'kind' | 'quantity' | 'reorder_level'>[],
  centres: Centre[],
  noCentreName: string
): CentreTotal[] {
  const zero = () => Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
  const rows = new Map<string, CentreTotal>(
    centres.map((c) => [c.id, { centre: c.id, name: c.name, items: 0, quantity: zero(), low: 0 }])
  );
  const none: CentreTotal = {
    centre: NO_CENTRE,
    name: noCentreName,
    items: 0,
    quantity: zero(),
    low: 0
  };
  for (const i of items) {
    const row = (i.centre_id ? rows.get(i.centre_id) : undefined) ?? none;
    row.items += 1;
    row.quantity[i.kind] += i.quantity;
    if (isLow(i)) row.low += 1;
  }
  return [...rows.values(), ...(none.items > 0 ? [none] : [])];
}

/** Items grouped by kind, in the page's order, sorted by name. */
export function grouped(
  items: Item[],
  partName: (id: string) => string
): { kind: Kind; items: Item[] }[] {
  return KINDS.map((kind) => ({
    kind,
    items: items
      .filter((i) => i.kind === kind)
      .sort((a, b) => itemName(a, partName).localeCompare(itemName(b, partName)))
  })).filter((g) => g.items.length > 0);
}

// --- The add and change form ----------------------------------------------------------------

export interface ItemForm {
  kind: Kind;
  /** A catalogue part id, or '' for a named item. */
  part: string;
  name: string;
  quantity: string;
  place: string;
  condition: (typeof CONDITIONS)[number];
  source: string;
  reorder_level: string;
  class_id: string;
  /** A shared item's centre (IN-4a); '' for none. A class's item is at its class's centre. */
  centre_id: string;
  kit_parts: { part: string; expected: string; missing: string }[];
  care_bag: string;
  care_case: string;
  care_battery: string;
  broken_reason: string;
  adult_only: boolean;
}

export const emptyForm = (classId = '', centreId = ''): ItemForm => ({
  kind: 'part',
  part: '',
  name: '',
  quantity: '0',
  place: '',
  condition: 'good',
  source: '',
  reorder_level: '',
  class_id: classId,
  centre_id: classId ? '' : centreId,
  kit_parts: [],
  care_bag: '',
  care_case: '',
  care_battery: '',
  broken_reason: '',
  adult_only: false
});

export const formFrom = (i: Item): ItemForm => ({
  kind: i.kind,
  part: i.part ?? '',
  name: i.name ?? '',
  quantity: String(i.quantity),
  place: i.place ?? '',
  condition: i.condition,
  source: i.source ?? '',
  reorder_level: i.reorder_level === null ? '' : String(i.reorder_level),
  class_id: i.class_id ?? '',
  centre_id: i.class_id ? '' : (i.centre_id ?? ''),
  kit_parts: i.kit_parts.map((p) => ({
    part: p.part,
    expected: String(p.expected),
    missing: String(p.missing)
  })),
  care_bag: i.care_bag ?? '',
  care_case: i.care_case ?? '',
  care_battery: i.care_battery ?? '',
  broken_reason: i.broken_reason ?? '',
  adult_only: i.adult_only ?? false
});

const whole = (s: string, min: number, max: number) => {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};

/** What's wrong with the form, as message keys; empty when it can be saved. */
export function formProblems(f: ItemForm, admin: boolean): string[] {
  const out: string[] = [];
  if (!f.part && !f.name.trim()) out.push('inventory_need_name');
  if (f.name.trim().length > MAX_NAME) out.push('inventory_name_long');
  if (whole(f.quantity, 0, MAX_QUANTITY) === null) out.push('inventory_bad_quantity');
  if (f.place.trim().length > MAX_PLACE) out.push('inventory_place_long');
  if (f.kind === 'consumable' && f.reorder_level.trim() !== '')
    if (whole(f.reorder_level, 0, MAX_QUANTITY) === null) out.push('inventory_bad_reorder');
  if (!admin && !f.class_id) out.push('inventory_need_class');
  if (f.condition === 'broken' && !f.broken_reason) out.push('inventory_need_reason');
  if (f.kind === 'kit')
    for (const p of f.kit_parts)
      if (
        !p.part ||
        whole(p.expected, 1, 1000) === null ||
        whole(p.missing || '0', 0, MAX_QUANTITY) === null
      ) {
        out.push('inventory_bad_kit_part');
        break;
      }
  return out;
}

/**
 * The form as the server takes it (inventory_save's p_item). The centre goes only when the
 * organisation has centres, so other organisations' items are saved as before.
 */
export function toPayload(f: ItemForm, centres = false): Record<string, unknown> {
  return {
    ...(centres ? { centre_id: f.class_id ? null : f.centre_id || null } : {}),
    kind: f.kind,
    part: f.part || null,
    name: f.part ? null : f.name.trim(),
    quantity: Number(f.quantity.trim()),
    place: f.place.trim() || null,
    condition: f.condition,
    source: f.source || null,
    reorder_level:
      f.kind === 'consumable' && f.reorder_level.trim() !== '' ? Number(f.reorder_level) : null,
    class_id: f.class_id || null,
    adult_only: f.kind === 'tool' && f.adult_only,
    ...carePayload(f, needsCare({ kind: f.kind, part: f.part || null })),
    kit_parts:
      f.kind === 'kit'
        ? f.kit_parts.map((p) => ({
            part: p.part,
            expected: Number(p.expected),
            missing: Number(p.missing || '0')
          }))
        : []
  };
}

// --- The care check (board care BC-7) ------------------------------------------------------

export interface CareForm {
  condition: (typeof CONDITIONS)[number];
  broken_reason: string;
  care_bag: string;
  care_case: string;
  care_battery: string;
}

export const careFrom = (i: Item): CareForm => ({
  condition: i.condition,
  broken_reason: i.broken_reason ?? '',
  care_bag: i.care_bag ?? '',
  care_case: i.care_case ?? '',
  care_battery: i.care_battery ?? ''
});

/**
 * The care check as the server takes it (inventory_care's p_care, and part of inventory_save's
 * p_item): a reason only for a broken item, and bag, case and battery only for kits and boards.
 */
export function carePayload(c: CareForm, care: boolean): Record<string, string | null> {
  return {
    condition: c.condition,
    broken_reason: c.condition === 'broken' ? c.broken_reason || 'unknown' : null,
    care_bag: care ? c.care_bag || null : null,
    care_case: care ? c.care_case || null : null,
    care_battery: care ? c.care_battery || null : null
  };
}

/** Whether the stock take changed anything in the care check. */
export const careChanged = (i: Item, c: CareForm): boolean => {
  const was = careFrom(i);
  return (Object.keys(was) as (keyof CareForm)[]).some((k) => was[k] !== c[k]);
};
