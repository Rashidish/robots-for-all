import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import {
  inlineStyles,
  isSnapshot,
  keepNewest,
  MAX_SNAPSHOTS,
  memorySnapshots,
  readSnapshotFile,
  type Snapshot,
  snapshotFile
} from './snapshot';

const circuit: Circuit = {
  parts: [{ id: 'b1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } }],
  wires: []
};
const PIC = 'data:image/png;base64,iVBORw0KGgo=';
const snap = (id: string, at: number, program: string | null = null): Snapshot => ({
  id,
  at,
  circuit,
  program,
  pictures: { breakout: PIC, board: PIC, diagram: PIC }
});

describe('snapshot file (electronics lab EL-30)', () => {
  it('holds the circuit and the program, and reads back', () => {
    const file = snapshotFile({ circuit, program: 'from microbit import *' });
    const parsed: unknown = JSON.parse(file);
    expect(parsed).toMatchObject({ format: 'robot-for-all-snapshot', version: 1 });
    expect(readSnapshotFile(parsed)).toEqual({ circuit, program: 'from microbit import *' });
    expect(readSnapshotFile(JSON.parse(snapshotFile({ circuit, program: null })))).toEqual({
      circuit,
      program: null
    });
  });

  it('holds no name: only the format, version, circuit and program', () => {
    const parsed = JSON.parse(snapshotFile({ circuit, program: null })) as object;
    expect(Object.keys(parsed).sort()).toEqual(['circuit', 'format', 'program', 'version']);
  });

  it('refuses other files and broken circuits', () => {
    expect(readSnapshotFile(null)).toBeNull();
    expect(readSnapshotFile({ format: 'robot-for-all-circuit', version: 1, circuit })).toBeNull();
    expect(
      readSnapshotFile({ format: 'robot-for-all-snapshot', version: 2, circuit, program: null })
    ).toBeNull();
    expect(
      readSnapshotFile({
        format: 'robot-for-all-snapshot',
        version: 1,
        circuit: { parts: 'no' },
        program: null
      })
    ).toBeNull();
    expect(
      readSnapshotFile({ format: 'robot-for-all-snapshot', version: 1, circuit, program: 5 })
    ).toBeNull();
  });
});

describe('kept snapshots', () => {
  it('a kept snapshot needs all three PNG pictures', () => {
    expect(isSnapshot(snap('a', 1))).toBe(true);
    expect(isSnapshot({ ...snap('a', 1), pictures: { breakout: PIC, board: PIC } })).toBe(false);
    expect(
      isSnapshot({
        ...snap('a', 1),
        pictures: { breakout: PIC, board: PIC, diagram: 'data:image/svg+xml,<svg/>' }
      })
    ).toBe(false);
    expect(isSnapshot({ ...snap('a', 1), at: 'now' })).toBe(false);
    // The last serial log (EL-i3c) goes with it, as CSV, or not at all.
    expect(isSnapshot({ ...snap('a', 1), serial: 'Seconds,Line\n' })).toBe(true);
    expect(isSnapshot({ ...snap('a', 1), serial: 3 })).toBe(false);
  });

  it('keeps the newest 12, newest first', async () => {
    const all = Array.from({ length: 15 }, (_, i) => snap(`s${String(i)}`, i));
    const kept = keepNewest(all);
    expect(kept).toHaveLength(MAX_SNAPSHOTS);
    expect(kept[0]?.id).toBe('s14');
    expect(kept.at(-1)?.id).toBe('s3');

    const store = memorySnapshots();
    for (const s of all) await store.put(s);
    expect((await store.list()).map((s) => s.id)).toEqual(kept.map((s) => s.id));
    expect((await store.remove('s14'))[0]?.id).toBe('s13');
  });
});

/** A small stand-in for an SVG tree: enough for inlineStyles. */
class Node {
  attrs = new Map<string, string>();
  children: Node[] = [];
  parent: Node | null = null;
  constructor(
    public tagName: string,
    public style: Record<string, string> = {}
  ) {}
  add(...kids: Node[]): this {
    for (const k of kids) {
      k.parent = this;
      this.children.push(k);
    }
    return this;
  }
  querySelectorAll(): Node[] {
    return this.children.flatMap((c) => [c, ...c.querySelectorAll()]);
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
  }
}
const tree = () =>
  new Node('svg', { fill: 'none' }).add(
    new Node('circle', { fill: 'rgb(13, 92, 99)', stroke: '' }).add(new Node('animate')),
    new Node('text', { 'font-size': '12px', 'text-anchor': 'middle' }),
    new Node('title')
  );

describe('pictures of the views', () => {
  it('copies each shape’s computed style as attributes, drops animations and titles', () => {
    const from = tree();
    const to = tree();
    for (const n of [to, ...to.querySelectorAll()]) n.setAttribute('class', 'x');
    inlineStyles(from as unknown as Element, to as unknown as Element, (e) => ({
      getPropertyValue: (p: string) => (e as unknown as Node).style[p] ?? ''
    }));
    expect(to.attrs.get('fill')).toBe('none');
    const [circle, text] = to.children;
    expect(circle?.attrs.get('fill')).toBe('rgb(13, 92, 99)');
    expect(circle?.attrs.has('stroke')).toBe(false);
    expect(circle?.attrs.has('class')).toBe(false);
    expect(circle?.children).toHaveLength(0);
    expect(text?.attrs.get('font-size')).toBe('12px');
    expect(text?.attrs.get('text-anchor')).toBe('middle');
    expect(to.children.map((c) => c.tagName)).toEqual(['circle', 'text']);
  });
});
