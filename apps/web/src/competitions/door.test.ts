import { describe, expect, it } from 'vitest';
import {
  asOffline,
  deskHost,
  difference,
  type DoorSale,
  payLink,
  pendingCash,
  pendingSales,
  queueCash,
  queueSale,
  saveDesk,
  savedDesk,
  settleCash,
  settleSales,
  typesForHost
} from './door';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v)
  };
};
const sale = (client_id: string): DoorSale => ({
  client_id,
  type: 't',
  seats: 1,
  method: 'cash',
  desk: 'Gate 1',
  at: '2026-12-19T08:00:00Z'
});

describe('door outbox', () => {
  it('keeps sales per event until the database answers', () => {
    const s = memory();
    queueSale(s, 'a', sale('1'));
    queueSale(s, 'a', sale('2'));
    queueSale(s, 'b', sale('3'));
    expect(pendingSales(s, 'a').map((x) => x.client_id)).toEqual(['1', '2']);
    expect(settleSales(s, 'a', ['1']).map((x) => x.client_id)).toEqual(['2']);
    settleSales(s, 'a', ['2']);
    expect(pendingSales(s, 'a')).toEqual([]);
    expect(pendingSales(s, 'b')).toHaveLength(1);
    expect(asOffline(pendingSales(s, 'b'))[0]?.offline).toBe(true);
  });

  it('keeps cash entries and the desk; a broken store loses nothing else', () => {
    const s = memory();
    queueCash(s, 'a', {
      client_id: 'c',
      desk: 'Gate 1',
      kind: 'float',
      amount_cents: 100,
      at: 'x'
    });
    expect(pendingCash(s, 'a')).toHaveLength(1);
    expect(settleCash(s, 'a', 'c')).toEqual([]);
    saveDesk(s, '  Gate 2  ');
    expect(savedDesk(s)).toBe('Gate 2');
    const broken = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('full');
      }
    };
    expect(pendingSales(broken, 'a')).toEqual([]);
    expect(() => queueSale(broken, 'a', sale('1'))).not.toThrow();
    expect(savedDesk(undefined)).toBe('');
  });

  it('links to the order page and works out the cash difference', () => {
    expect(payLink('https://robotsforall.org.za', 'T-2026-ABC234', 'tok')).toBe(
      'https://robotsforall.org.za/competitions/ticket/#T-2026-ABC234.tok'
    );
    const f = {
      tickets: 0,
      free_tickets: 0,
      cash_cents: 6000,
      cash_sales: 1,
      card_machine_cents: 0,
      card_machine_sales: 0,
      link_cents: 0,
      link_sales: 0,
      float_cents: 20000,
      in_cents: 0,
      out_cents: 5000,
      expected_cash_cents: 21000
    };
    expect(difference(20000, f)).toBe(-1000);
    expect(difference(21000, f)).toBe(0);
  });
});

describe('door desks on co-hosted events (EV-PAY-c2)', () => {
  const hosts = [
    { id: 'lead', name: 'Robot League SA', lead: true },
    { id: 'co', name: 'Maker Trust', lead: false }
  ];
  const desks = [{ desk: 'Gate 2', host: 'co' }];

  it('a made desk keeps its host; a new one takes the chosen host', () => {
    expect(deskHost(hosts, desks, ' Gate 2 ', '')).toBe('co');
    expect(deskHost(hosts, desks, 'Gate 1', 'co')).toBe('co');
    expect(deskHost(hosts, desks, 'Gate 1', 'lead')).toBeNull();
    expect(deskHost(hosts, desks, 'Gate 1', '')).toBeNull();
    expect(deskHost(hosts, desks, 'Gate 1', 'someone else')).toBeNull();
  });

  it('a desk sells only its own host’s ticket types', () => {
    const types = [{ id: 'a', host: null }, { id: 'b', host: 'co' }, { id: 'c' }];
    expect(typesForHost(types, null).map((x) => x.id)).toEqual(['a', 'c']);
    expect(typesForHost(types, 'co').map((x) => x.id)).toEqual(['b']);
  });
});
