import { describe, expect, it } from 'vitest';
import {
  MAX_MINE,
  emptyMine,
  isMyItem,
  memoryMine,
  mergeImport,
  mineFile,
  mineFormFrom,
  mineFromForm,
  mineProblems,
  readMineFile,
  type MyItem
} from './mine';

const item = (over: Partial<MyItem> = {}): MyItem => ({
  id: 'item-0001',
  kind: 'part',
  part: 'dc-motor',
  name: null,
  code: null,
  quantity: 2,
  place: 'Garage shelf',
  reorder_level: null,
  at: 1000,
  ...over
});

describe('my inventory items', () => {
  it('checks what an item may hold', () => {
    expect(isMyItem(item())).toBe(true);
    expect(isMyItem(item({ kind: 'board', part: null, code: 'MB-7Q2K' }))).toBe(true);
    expect(isMyItem(item({ kind: 'board', part: null }))).toBe(false);
    expect(isMyItem(item({ part: null }))).toBe(false);
    expect(isMyItem(item({ reorder_level: 3 }))).toBe(false);
    expect(isMyItem(item({ kind: 'consumable', reorder_level: 3 }))).toBe(true);
    expect(isMyItem(item({ quantity: -1 }))).toBe(false);
    expect(isMyItem(item({ id: 'x' }))).toBe(false);
    expect(isMyItem(null)).toBe(false);
  });

  it('round-trips through the form', () => {
    const board = mineFromForm(
      { ...emptyMine(), kind: 'board', code: 'mb-7q2k', name: 'Blue micro:bit' },
      'item-0002',
      5
    );
    expect(board).toEqual({
      id: 'item-0002',
      kind: 'board',
      part: null,
      name: 'Blue micro:bit',
      code: 'MB-7Q2K',
      quantity: 1,
      place: null,
      reorder_level: null,
      at: 5
    });
    expect(mineFromForm(mineFormFrom(item()), 'item-0001', 1000)).toEqual(item());
  });

  it('lists form problems as message keys', () => {
    expect(mineProblems(emptyMine())).toEqual(['inventory_need_name']);
    expect(mineProblems({ ...emptyMine(), kind: 'board', code: 'x' })).toEqual([
      'inventory_mine_bad_code'
    ]);
    expect(mineProblems({ ...emptyMine(), name: 'Straws', quantity: '1.5' })).toEqual([
      'inventory_bad_quantity'
    ]);
    expect(
      mineProblems({ ...emptyMine(), kind: 'consumable', name: 'Glue', reorder_level: 'x' })
    ).toEqual(['inventory_bad_reorder']);
  });
});

describe('export and import', () => {
  it('reads back what it wrote, skipping bad items', () => {
    const file = mineFile([item()]);
    expect(readMineFile(file)).toEqual({ items: [item()], skipped: 0 });
    const bad = JSON.stringify({
      format: 'robot-for-all-inventory',
      version: 1,
      items: [item(), { id: 'nope' }]
    });
    expect(readMineFile(bad)).toEqual({ items: [item()], skipped: 1 });
    expect(readMineFile('not json')).toBeNull();
    expect(readMineFile(JSON.stringify({ format: 'other', version: 1, items: [] }))).toBeNull();
  });

  it('adds new items and keeps the newer of the same item', () => {
    const now = [item(), item({ id: 'item-0002', at: 9000 })];
    const imported = [
      item({ quantity: 5, at: 2000 }),
      item({ id: 'item-0002', quantity: 1, at: 10 }),
      item({ id: 'item-0003' })
    ];
    const r = mergeImport(now, imported);
    expect(r.added).toBe(1);
    expect(r.updated).toBe(1);
    expect(Object.fromEntries(r.items.map((i) => [i.id, i.quantity]))).toEqual({
      'item-0001': 5,
      'item-0002': 2,
      'item-0003': 2
    });
  });
});

describe('the store', () => {
  it('keeps at most the limit', async () => {
    const s = memoryMine();
    for (let n = 0; n < MAX_MINE + 3; n += 1)
      await s.put(item({ id: `item-${String(n).padStart(4, '0')}` }));
    expect(await s.list()).toHaveLength(MAX_MINE);
    expect(await s.remove('item-0000')).toHaveLength(MAX_MINE - 1);
    expect(await s.replaceAll([item()])).toEqual([item()]);
  });
});
