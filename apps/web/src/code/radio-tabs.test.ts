import { describe, expect, it } from 'vitest';
import { type Channel, joinTabs, type TabPacket, tabPacket } from './radio-tabs';

/** Two fake tabs joined like BroadcastChannel: a message reaches every other channel. */
function pair(): [Channel, Channel] {
  const make = (): Channel & { peer?: Channel } => ({
    onmessage: null,
    postMessage(message: TabPacket) {
      this.peer?.onmessage?.({ data: message });
    },
    close() {}
  });
  const a = make();
  const b = make();
  a.peer = b;
  b.peer = a;
  return [a, b];
}

describe('radio between tabs (sim-radio SR-9)', () => {
  it('passes a packet to the other tab’s micro:bits in the same group only', () => {
    const [a, b] = pair();
    const got: string[] = [];
    const tabA = joinTabs(a, 'A', () => []);
    joinTabs(b, 'B', () => [
      { radio: { enabled: true, group: 1 }, deliver: () => got.push('b1') },
      { radio: { enabled: true, group: 2 }, deliver: () => got.push('b2') },
      { radio: { enabled: false, group: 1 }, deliver: () => got.push('off') }
    ]);
    tabA.send({ enabled: true, group: 1 }, new Uint8Array([1, 0, 1, 5]));
    expect(got).toEqual(['b1']);
    tabA.send({ enabled: false, group: 1 }, new Uint8Array([1]));
    expect(got).toEqual(['b1']);
  });

  it('ignores its own messages and anything that isn’t a packet', () => {
    const [a] = pair();
    const got: number[] = [];
    joinTabs(a, 'A', () => [{ radio: { enabled: true, group: 1 }, deliver: () => got.push(1) }]);
    a.onmessage?.({
      data: { from: 'A', radio: { enabled: true, group: 1 }, data: new Uint8Array(1) }
    });
    a.onmessage?.({ data: 'hello' });
    a.onmessage?.({
      data: { from: 'B', radio: { enabled: true, group: 1 }, data: new Uint8Array(400) }
    });
    expect(got).toEqual([]);
    expect(tabPacket({ from: 'B', radio: { enabled: true }, data: new Uint8Array(1) })).toBeNull();
  });
});
