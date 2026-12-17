// My inventory (docs/specs/inventory.md IN-8; IN-c1): an individual adult's own kits, parts,
// consumables and boards, kept only on this phone (IndexedDB), with export and import as a file
// so it survives a new phone. Nothing here is sent to our servers, and a board is only the code
// the person types in: it is never joined to the board register (EL-38).

export const MINE_FORMAT = 'robot-for-all-inventory';
export const MINE_VERSION = 1;
export const MAX_MINE = 500;

export const MINE_KINDS = ['kit', 'part', 'consumable', 'board'] as const;
export type MineKind = (typeof MINE_KINDS)[number];

export interface MyItem {
  id: string;
  kind: MineKind;
  /** A parts catalogue id, or null for a named item (or a board). */
  part: string | null;
  name: string | null;
  /** A board's code, as the person typed it (EL-41). */
  code: string | null;
  quantity: number;
  place: string | null;
  reorder_level: number | null;
  /** Milliseconds since 1970 when it last changed. */
  at: number;
}

const PART = /^[a-z0-9][a-z0-9-]{1,59}$/;
const CODE = /^[A-Za-z0-9-]{3,20}$/;
const ID = /^[A-Za-z0-9-]{8,64}$/;
const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max;
const count = (v: unknown) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000;

/** A well-formed item (from storage or an imported file). */
export function isMyItem(v: unknown): v is MyItem {
  if (!v || typeof v !== 'object') return false;
  const i = v as Record<string, unknown>;
  if (typeof i['id'] !== 'string' || !ID.test(i['id'])) return false;
  if (!(MINE_KINDS as readonly unknown[]).includes(i['kind'])) return false;
  if (i['part'] !== null && !(typeof i['part'] === 'string' && PART.test(i['part']))) return false;
  if (i['name'] !== null && !text(i['name'], 60)) return false;
  if (i['code'] !== null && !(typeof i['code'] === 'string' && CODE.test(i['code']))) return false;
  if (i['kind'] === 'board' ? i['code'] === null : i['part'] === null && i['name'] === null)
    return false;
  if (!count(i['quantity'])) return false;
  if (i['place'] !== null && !text(i['place'], 40)) return false;
  if (i['reorder_level'] !== null && !(count(i['reorder_level']) && i['kind'] === 'consumable'))
    return false;
  return typeof i['at'] === 'number' && Number.isFinite(i['at']);
}

/** The export file's text. */
export function mineFile(items: readonly MyItem[]): string {
  return JSON.stringify({ format: MINE_FORMAT, version: MINE_VERSION, items }, null, 2);
}

/** The items in an exported file; bad items are skipped and counted. */
export function readMineFile(raw: string): { items: MyItem[]; skipped: number } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const f = parsed as { format?: unknown; version?: unknown; items?: unknown } | null;
  if (!f || f.format !== MINE_FORMAT || f.version !== MINE_VERSION || !Array.isArray(f.items))
    return null;
  const items = f.items.filter(isMyItem);
  return { items: items.slice(0, MAX_MINE), skipped: f.items.length - items.length };
}

/**
 * The list after an import: imported items replace the same item on the phone when they are
 * newer, others are added; at most MAX_MINE items are kept.
 */
export function mergeImport(
  now: readonly MyItem[],
  imported: readonly MyItem[]
): { items: MyItem[]; added: number; updated: number } {
  const by = new Map(now.map((i) => [i.id, i]));
  let added = 0;
  let updated = 0;
  for (const i of imported) {
    const had = by.get(i.id);
    if (!had) {
      if (by.size >= MAX_MINE) continue;
      added += 1;
      by.set(i.id, i);
    } else if (i.at > had.at) {
      updated += 1;
      by.set(i.id, i);
    }
  }
  return { items: [...by.values()], added, updated };
}

// --- The add and change form ----------------------------------------------------------------

export interface MineForm {
  kind: MineKind;
  part: string;
  name: string;
  code: string;
  quantity: string;
  place: string;
  reorder_level: string;
}

export const emptyMine = (): MineForm => ({
  kind: 'part',
  part: '',
  name: '',
  code: '',
  quantity: '1',
  place: '',
  reorder_level: ''
});

export const mineFormFrom = (i: MyItem): MineForm => ({
  kind: i.kind,
  part: i.part ?? '',
  name: i.name ?? '',
  code: i.code ?? '',
  quantity: String(i.quantity),
  place: i.place ?? '',
  reorder_level: i.reorder_level === null ? '' : String(i.reorder_level)
});

const whole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : null);

/** What's wrong with the form, as message keys. */
export function mineProblems(f: MineForm): string[] {
  const out: string[] = [];
  if (f.kind === 'board') {
    if (!CODE.test(f.code.trim())) out.push('inventory_mine_bad_code');
  } else if (!f.part && !f.name.trim()) out.push('inventory_need_name');
  if (f.name.trim().length > 60) out.push('inventory_name_long');
  const q = whole(f.quantity);
  if (q === null || q > 100_000) out.push('inventory_bad_quantity');
  if (f.place.trim().length > 40) out.push('inventory_place_long');
  if (f.kind === 'consumable' && f.reorder_level.trim() !== '') {
    const r = whole(f.reorder_level);
    if (r === null || r > 100_000) out.push('inventory_bad_reorder');
  }
  return out;
}

/** The item from a checked form. */
export function mineFromForm(f: MineForm, id: string, at: number): MyItem {
  const board = f.kind === 'board';
  return {
    id,
    kind: f.kind,
    part: board ? null : f.part || null,
    name: board ? f.name.trim() || null : f.part ? null : f.name.trim(),
    code: board ? f.code.trim().toUpperCase() : null,
    quantity: board ? 1 : Number(f.quantity.trim()),
    place: f.place.trim() || null,
    reorder_level:
      f.kind === 'consumable' && f.reorder_level.trim() !== '' ? Number(f.reorder_level) : null,
    at
  };
}

// --- Where it is kept ----------------------------------------------------------------------------

export interface MineStore {
  list(): Promise<MyItem[]>;
  put(item: MyItem): Promise<MyItem[]>;
  remove(id: string): Promise<MyItem[]>;
  replaceAll(items: readonly MyItem[]): Promise<MyItem[]>;
}

/** Kept in memory (tests, or when the phone's storage can't be opened). */
export function memoryMine(start: readonly MyItem[] = []): MineStore {
  const all = new Map(start.map((i) => [i.id, i]));
  const list = async () => [...all.values()];
  return {
    list,
    async put(item) {
      if (all.has(item.id) || all.size < MAX_MINE) all.set(item.id, item);
      return list();
    },
    async remove(id) {
      all.delete(id);
      return list();
    },
    async replaceAll(items) {
      all.clear();
      for (const i of items.slice(0, MAX_MINE)) all.set(i.id, i);
      return list();
    }
  };
}

const DB = 'rfa-my-inventory';
const STORE = 'items';

/** The phone's own store (IndexedDB); falls back to memory when it can't be opened. */
export function browserMine(): MineStore {
  if (typeof indexedDB === 'undefined') return memoryMine();
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error ?? new Error('my inventory'));
    }));
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (db) =>
        new Promise<T>((ok, fail) => {
          const req = fn(db.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => ok(req.result);
          req.onerror = () => fail(req.error ?? new Error('my inventory'));
        })
    );
  const list = async (): Promise<MyItem[]> =>
    (await run<unknown[]>('readonly', (s) => s.getAll())).filter(isMyItem);
  return {
    list,
    async put(item) {
      const now = await list();
      if (now.length < MAX_MINE || now.some((i) => i.id === item.id))
        await run('readwrite', (s) => s.put(item));
      return list();
    },
    async remove(id) {
      await run('readwrite', (s) => s.delete(id));
      return list();
    },
    async replaceAll(items) {
      await run('readwrite', (s) => s.clear());
      for (const i of items.slice(0, MAX_MINE)) await run('readwrite', (s) => s.put(i));
      return list();
    }
  };
}

// --- Stored by Robots For All (IN-c2; inventory spec IN-8) ----------------------------------------

/** Where My inventory is kept, and the stored list, as the account sends it. */
export interface MineRemote {
  /** Null until the person has chosen. */
  choice: 'phone' | 'stored' | null;
  /** Whether storing is switched on (inventory.individual_stored). */
  can_store: boolean;
  items: MyItem[];
}

export type MineRpc = <T>(fn: string, args?: Record<string, unknown>) => Promise<T>;

/** The account's answer, with bad items left out. */
export function readRemote(raw: unknown): MineRemote | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const choice = r['choice'] === 'phone' || r['choice'] === 'stored' ? r['choice'] : null;
  const items = Array.isArray(r['items']) ? r['items'].filter(isMyItem) : [];
  return { choice, can_store: r['can_store'] === true, items };
}

/** The list kept on the account: the same calls as the phone's, sent through /db/. */
export function serverMine(rpc: MineRpc, start: readonly MyItem[]): MineStore {
  let items = [...start];
  return {
    list: () => Promise.resolve(items),
    async put(item) {
      await rpc('my_inventory_put', { p_item: item });
      items = [...items.filter((i) => i.id !== item.id), item];
      return items;
    },
    async remove(id) {
      await rpc('my_inventory_remove', { p_id: id });
      items = items.filter((i) => i.id !== id);
      return items;
    },
    async replaceAll(next) {
      const kept = next.slice(0, MAX_MINE);
      await rpc('my_inventory_store', { p_items: kept });
      items = [...kept];
      return items;
    }
  };
}

/**
 * Moves the list to the account: copies it there first, then empties the phone. If the copy
 * fails, nothing on the phone is touched.
 */
export async function moveToAccount(phone: MineStore, rpc: MineRpc): Promise<MineStore> {
  const items = await phone.list();
  const stored = serverMine(rpc, []);
  await stored.replaceAll(items);
  await phone.replaceAll([]);
  return stored;
}

/**
 * Moves the list to the phone: copies it there first (adding to anything already on the phone,
 * newer items winning), then deletes it from the account.
 */
export async function moveToPhone(
  phone: MineStore,
  stored: readonly MyItem[],
  rpc: MineRpc
): Promise<MineStore> {
  const merged = mergeImport(await phone.list(), stored);
  await phone.replaceAll(merged.items);
  await rpc('my_inventory_keep_on_phone');
  return phone;
}
