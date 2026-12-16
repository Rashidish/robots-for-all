import { describe, expect, it } from 'vitest';
import {
  bandRect,
  clampBand,
  type QueuedScan,
  type ScanStore,
  scanId,
  scanSize,
  sendScans,
  toGrey
} from './scan';

const memoryStore = (rows: QueuedScan[]): ScanStore & { rows: Map<string, QueuedScan> } => {
  const map = new Map(rows.map((r) => [r.id, r]));
  return {
    rows: map,
    all: async () => [...map.values()],
    put: async (s) => void map.set(s.id, s),
    remove: async (id) => void map.delete(id)
  };
};
const page = (n: number, allocation = 'a1'): QueuedScan => ({
  id: scanId(allocation, 'l1', n),
  allocation,
  learner: 'l1',
  page: n,
  type: 'image/webp',
  bytes: new Uint8Array([1, 2, 3]),
  taken_at: `2027-02-10T08:0${n}:00Z`
});

describe('a page of a paper script on the phone (ASM-9b)', () => {
  it('keeps the name band on the page, at least 4% high', () => {
    expect(clampBand({ top: 0.95, height: 0.2 })).toEqual({ top: 0.8, height: 0.2 });
    expect(clampBand({ top: -1, height: 0 })).toEqual({ top: 0, height: 0.04 });
    expect(clampBand({ top: Number.NaN, height: Number.NaN })).toEqual({ top: 0, height: 0.12 });
  });

  it('paints the band rounded outwards, across the whole width', () => {
    expect(bandRect({ top: 0.1, height: 0.1 }, 1000, 1414)).toEqual({
      x: 0,
      y: 141,
      w: 1000,
      h: 143
    });
    expect(bandRect({ top: 0.9, height: 0.1 }, 100, 100)).toEqual({ x: 0, y: 90, w: 100, h: 10 });
  });

  it('shrinks a page to a long edge of 1600 px, never enlarges', () => {
    expect(scanSize(3024, 4032)).toEqual({ w: 1200, h: 1600 });
    expect(scanSize(800, 600)).toEqual({ w: 800, h: 600 });
  });

  it('turns pixels grey', () => {
    const d = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 128]);
    toGrey(d);
    expect([...d]).toEqual([76, 76, 76, 255, 29, 29, 29, 128]);
  });

  it('sends waiting pages as the teacher, keeps them offline, drops refused ones', async () => {
    const store = memoryStore([page(2), page(1), page(1, 'other')]);
    const seen: { scan: unknown; auth: string }[] = [];
    let mode: 'ok' | 'offline' | 'refuse' | 'signed-out' = 'offline';
    const doFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (mode === 'offline') throw new TypeError('offline');
      const h = init?.headers as Record<string, string>;
      seen.push({ scan: JSON.parse(h['x-rfa-scan'] ?? ''), auth: h.authorization ?? '' });
      if (mode === 'signed-out') return new Response(null, { status: 401 });
      if (mode === 'refuse')
        return new Response(JSON.stringify({ error: 'scans are not on for this school' }), {
          status: 403
        });
      return new Response('{}', { status: 201 });
    }) as typeof fetch;

    expect(await sendScans(store, 'a1', 't', doFetch)).toEqual({
      sent: 0,
      left: 2,
      signedOut: false,
      refused: null
    });
    mode = 'signed-out';
    expect((await sendScans(store, 'a1', 't', doFetch)).signedOut).toBe(true);
    expect(store.rows.size).toBe(3);
    mode = 'ok';
    seen.length = 0;
    expect(await sendScans(store, 'a1', 't', doFetch)).toMatchObject({ sent: 2, left: 0 });
    expect(seen.map((s) => s.scan)).toEqual([
      { allocation: 'a1', learner: 'l1', page: 1, covered: true },
      { allocation: 'a1', learner: 'l1', page: 2, covered: true }
    ]);
    expect(seen[0]?.auth).toBe('Bearer t');
    mode = 'refuse';
    expect(await sendScans(store, 'other', 't', doFetch)).toEqual({
      sent: 0,
      left: 0,
      signedOut: false,
      refused: 'scans are not on for this school'
    });
  });
});
