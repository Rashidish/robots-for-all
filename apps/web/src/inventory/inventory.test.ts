import { describe, expect, it } from 'vitest';
import {
  cacheListing,
  cachedListing,
  emptyForm,
  formFrom,
  formProblems,
  grouped,
  isLow,
  itemName,
  missingParts,
  pendingCounts,
  queueCount,
  sendCounts,
  toPayload,
  withPending,
  type Item,
  type Listing
} from './inventory';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};

const item = (over: Partial<Item> = {}): Item => ({
  id: 'i1',
  class_id: null,
  kind: 'part',
  part: 'dc-motor',
  name: null,
  quantity: 12,
  place: 'Lab cupboard',
  condition: 'good',
  source: null,
  reorder_level: null,
  flagged: false,
  updated_at: '2026-12-16T08:00:00Z',
  kit_parts: [],
  may_change: true,
  ...over
});
const listing = (items: Item[]): Listing => ({ admin: true, items, alerts: [], stocktake: null });
const partName = (id: string) => ({ 'dc-motor': 'DC motor' })[id] ?? id;

describe('the list kept on the phone', () => {
  it('is kept per adult and organisation', () => {
    const s = memory();
    cacheListing(s, 'u1', 'o1', listing([item()]), '2026-12-16T08:00:00Z');
    expect(cachedListing(s, 'u1', 'o1')?.listing.items).toHaveLength(1);
    expect(cachedListing(s, 'u2', 'o1')).toBeNull();
    expect(cachedListing(s, 'u1', 'o2')).toBeNull();
    expect(cachedListing(null, 'u1', 'o1')).toBeNull();
  });
});

describe('counts made offline', () => {
  it('wait per adult, a later count replacing the earlier but keeping when it was first seen', () => {
    const s = memory();
    queueCount(s, 'u1', 'o1', item(), 10);
    queueCount(s, 'u1', 'o1', { id: 'i1', updated_at: '2026-12-16T09:00:00Z' }, 9);
    queueCount(s, 'u1', 'o1', item(), -1);
    queueCount(s, 'u1', 'o1', item(), 1.5);
    expect(pendingCounts(s, 'u1')).toEqual([
      { item: 'i1', org: 'o1', quantity: 9, seen: '2026-12-16T08:00:00Z', stocktake: null }
    ]);
    expect(pendingCounts(s, 'u2')).toEqual([]);
    expect(pendingCounts(s, 'u1', 'o2')).toEqual([]);
    expect(withPending(listing([item()]), pendingCounts(s, 'u1')).items[0]?.quantity).toBe(9);
  });

  it('are sent with when they were seen; refused ones are dropped, offline stops', async () => {
    const s = memory();
    queueCount(s, 'u1', 'o1', item(), 10, 'st1');
    queueCount(s, 'u1', 'o1', item({ id: 'i2' }), 4);
    queueCount(s, 'u1', 'o1', item({ id: 'i3' }), 7);
    const calls: Record<string, unknown>[] = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      expect(fn).toBe('inventory_count');
      calls.push(args);
      if (args['p_item'] === 'i2') throw Object.assign(new Error('not found'), { status: 404 });
      if (args['p_item'] === 'i3') throw new TypeError('Failed to fetch');
      return { quantity: 8, flagged: true };
    };
    expect(await sendCounts(s, 'u1', rpc)).toEqual({ sent: 1, left: 1, flagged: 1, dropped: 1 });
    expect(calls[0]).toEqual({
      p_item: 'i1',
      p_quantity: 10,
      p_seen: '2026-12-16T08:00:00Z',
      p_stocktake: 'st1'
    });
    expect(pendingCounts(s, 'u1').map((p) => p.item)).toEqual(['i3']);
  });
});

describe('showing items', () => {
  it('names, low consumables, missing kit parts and groups', () => {
    expect(itemName(item(), partName)).toBe('DC motor');
    expect(itemName(item({ part: null, name: 'Straws' }), partName)).toBe('Straws');
    expect(isLow(item({ kind: 'consumable', quantity: 3, reorder_level: 5 }))).toBe(true);
    expect(isLow(item({ kind: 'consumable', quantity: 6, reorder_level: 5 }))).toBe(false);
    expect(isLow(item({ quantity: 0 }))).toBe(false);
    expect(
      missingParts(
        item({
          kit_parts: [
            { part: 'dc-motor', expected: 1, missing: 2 },
            { part: 'led', expected: 2, missing: 0 }
          ]
        })
      )
    ).toEqual([{ part: 'dc-motor', expected: 1, missing: 2 }]);
    const g = grouped(
      [
        item({ id: 'a', kind: 'consumable', part: null, name: 'Glue' }),
        item({ id: 'b', part: null, name: 'Straws' }),
        item({ id: 'c' }),
        item({ id: 'd', kind: 'kit', part: null, name: 'Sakha kit' })
      ],
      partName
    );
    expect(g.map((x) => [x.kind, x.items.map((i) => i.id)])).toEqual([
      ['kit', ['d']],
      ['part', ['c', 'b']],
      ['consumable', ['a']]
    ]);
  });
});

describe('the add and change form', () => {
  it('checks what the server checks', () => {
    expect(formProblems(emptyForm(), true)).toEqual(['inventory_need_name']);
    expect(formProblems({ ...emptyForm(), name: 'Straws' }, false)).toEqual([
      'inventory_need_class'
    ]);
    expect(formProblems({ ...emptyForm('c1'), name: 'Straws', quantity: 'x' }, false)).toEqual([
      'inventory_bad_quantity'
    ]);
    expect(
      formProblems({ ...emptyForm(), kind: 'consumable', name: 'Glue', reorder_level: '-2' }, true)
    ).toEqual(['inventory_bad_reorder']);
    expect(
      formProblems(
        {
          ...emptyForm(),
          kind: 'kit',
          name: 'Kit',
          kit_parts: [{ part: 'dc-motor', expected: '0', missing: '' }]
        },
        true
      )
    ).toEqual(['inventory_bad_kit_part']);
    expect(formProblems({ ...emptyForm(), place: 'x'.repeat(41), part: 'led' }, true)).toEqual([
      'inventory_place_long'
    ]);
  });

  it('round-trips an item and sends only what applies', () => {
    const kit = item({
      kind: 'kit',
      part: null,
      name: 'Sakha kit',
      kit_parts: [{ part: 'dc-motor', expected: 1, missing: 2 }]
    });
    expect(toPayload(formFrom(kit))).toEqual({
      kind: 'kit',
      part: null,
      name: 'Sakha kit',
      quantity: 12,
      place: 'Lab cupboard',
      condition: 'good',
      source: null,
      reorder_level: null,
      class_id: null,
      adult_only: false,
      broken_reason: null,
      care_bag: null,
      care_case: null,
      care_battery: null,
      kit_parts: [{ part: 'dc-motor', expected: 1, missing: 2 }]
    });
    const glue = { ...emptyForm('c1'), kind: 'part' as const, name: 'Glue', reorder_level: '5' };
    expect(toPayload(glue)).toMatchObject({ reorder_level: null, class_id: 'c1', kit_parts: [] });
    // Only a tool carries the adult-only flag (IN-5).
    expect(toPayload({ ...glue, adult_only: true })).toMatchObject({ adult_only: false });
    expect(toPayload({ ...glue, kind: 'tool', adult_only: true })).toMatchObject({
      adult_only: true
    });
  });

  it('counts the tools still in the cupboard', async () => {
    const { toolsIn } = await import('./inventory');
    expect(toolsIn({ quantity: 3 })).toBe(3);
    expect(
      toolsIn({
        quantity: 3,
        signouts: [
          {
            id: 's1',
            out_to: 'Ms Dlamini',
            class: false,
            quantity: 2,
            out_at: '2026-12-20T08:00:00Z',
            due_on: '2026-12-20',
            overdue: false
          }
        ]
      })
    ).toBe(1);
  });
});

describe('the care check (board care BC-7)', () => {
  it('is for kits and boards, not straws', async () => {
    const { needsCare, BOARD_PARTS } = await import('./inventory');
    const { readFileSync } = await import('node:fs');
    const catalogue = JSON.parse(readFileSync('content/parts/catalogue.json', 'utf8')) as {
      parts: { id: string }[];
    };
    for (const id of BOARD_PARTS) expect(catalogue.parts.map((p) => p.id)).toContain(id);
    expect(needsCare({ kind: 'kit', part: null })).toBe(true);
    expect(needsCare({ kind: 'part', part: 'microbit' })).toBe(true);
    expect(needsCare({ kind: 'part', part: 'drinking-straw' })).toBe(false);
  });
  it('sends a reason only when broken, and bag, case and battery only for kits and boards', async () => {
    const { carePayload, emptyForm, formProblems, toPayload } = await import('./inventory');
    const c = {
      condition: 'broken' as const,
      broken_reason: '',
      care_bag: 'ok',
      care_case: '',
      care_battery: 'damaged'
    };
    expect(carePayload(c, true)).toEqual({
      condition: 'broken',
      broken_reason: 'unknown',
      care_bag: 'ok',
      care_case: null,
      care_battery: 'damaged'
    });
    expect(carePayload({ ...c, condition: 'good', broken_reason: 'water' }, false)).toEqual({
      condition: 'good',
      broken_reason: null,
      care_bag: null,
      care_case: null,
      care_battery: null
    });
    const f = { ...emptyForm(), name: 'Straws', condition: 'broken' as const, care_bag: 'ok' };
    expect(formProblems(f, true)).toContain('inventory_need_reason');
    expect(toPayload({ ...f, broken_reason: 'water' })).toMatchObject({
      broken_reason: 'water',
      care_bag: null
    });
  });
});

describe('centres (IN-4a)', () => {
  it('filters by centre, by none, or not at all', async () => {
    const { atCentre, ALL_CENTRES, NO_CENTRE } = await import('./inventory');
    const items = [
      item({ id: 'a', centre_id: 's' }),
      item({ id: 'b', centre_id: null }),
      item({ id: 'c' })
    ];
    expect(atCentre(items, ALL_CENTRES).map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(atCentre(items, 's').map((i) => i.id)).toEqual(['a']);
    expect(atCentre(items, NO_CENTRE).map((i) => i.id)).toEqual(['b', 'c']);
  });

  it('adds up each centre, shows empty centres, and items at none only when there are some', async () => {
    const { centreTotals, NO_CENTRE } = await import('./inventory');
    const centres = [
      { id: 's', name: 'Soweto' },
      { id: 't', name: 'Tembisa' }
    ];
    const items = [
      item({ centre_id: 's', kind: 'part', quantity: 4 }),
      item({ centre_id: 's', kind: 'consumable', quantity: 2, reorder_level: 5 }),
      item({ centre_id: 'gone', kind: 'kit', quantity: 1 })
    ];
    const rows = centreTotals(items, centres, 'No centre');
    expect(rows.map((r) => [r.centre, r.items, r.low])).toEqual([
      ['s', 2, 1],
      ['t', 0, 0],
      [NO_CENTRE, 1, 0]
    ]);
    expect(rows[0]?.quantity).toMatchObject({ part: 4, consumable: 2, kit: 0 });
    expect(centreTotals(items.slice(0, 2), centres, 'No centre')).toHaveLength(2);
  });

  it('sends the centre only for organisations with centres, and none for a class item', () => {
    const f = { ...emptyForm('', 's'), name: 'Glue' };
    expect(f.centre_id).toBe('s');
    expect(emptyForm('c1', 's').centre_id).toBe('');
    expect(toPayload(f)).not.toHaveProperty('centre_id');
    expect(toPayload(f, true)).toMatchObject({ centre_id: 's' });
    expect(toPayload({ ...f, class_id: 'c1' }, true)).toMatchObject({ centre_id: null });
    expect(formFrom(item({ class_id: 'c1', centre_id: 's' })).centre_id).toBe('');
    expect(formFrom(item({ centre_id: 's' })).centre_id).toBe('s');
  });
});
