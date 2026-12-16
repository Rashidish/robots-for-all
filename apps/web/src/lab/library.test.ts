import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { TRAY } from './layout';
import { FAMILIES, kitFor, LIBRARY, shownParts } from './library';

const name = (k: string) => k;
const start: Circuit = {
  parts: [{ id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' } }],
  wires: []
};

describe('the lab’s parts library (EL-17 to EL-19)', () => {
  it('has every tray part once, in one of the five families, with a topic that exists', () => {
    expect(LIBRARY.map((p) => p.kind)).toEqual([...TRAY]);
    for (const p of LIBRARY) {
      expect(FAMILIES).toContain(p.family);
      expect(readFileSync(`content/electronics/${p.topic}/picture.svg`, 'utf8')).toContain('<svg');
    }
  });

  it('never shows another part’s picture: parts sharing a topic have their own', () => {
    const byPicture = new Map<string, string[]>();
    for (const p of LIBRARY)
      byPicture.set(p.picture, [...(byPicture.get(p.picture) ?? []), p.kind]);
    expect([...byPicture.values()].filter((kinds) => kinds.length > 1)).toEqual([]);
    for (const p of LIBRARY.filter((x) => x.picture.startsWith('/lab/parts/'))) {
      const svg = readFileSync(`apps/web/public${p.picture}`, 'utf8');
      expect(svg).toContain('<svg');
      expect(svg).not.toMatch(/<text/); // pictures carry no words
    }
    expect(LIBRARY.find((p) => p.kind === 'resistor')?.picture).toBe(
      '/lab/parts/resistor/picture.svg'
    );
  });

  it('never has mains, coin cells or 9 V batteries (CLAUDE.md §8)', () => {
    for (const p of LIBRARY) expect(p.volts).not.toMatch(/230|9 V|coin/);
  });

  it('puts the lesson’s kit first: its circuit’s parts and the parts of its topics', () => {
    expect(kitFor(null, [])).toEqual([]);
    expect(kitFor(start, ['led'])).toEqual(['battery', 'resistor', 'led']);
    expect(kitFor(null, ['microcontroller'])).toEqual(['microbit']);
  });

  it('filters by family, kit and search; Show all parts lifts the kit', () => {
    const kit = kitFor(start, ['led']);
    expect(shownParts('all', kit, false, '', name).map((p) => p.kind)).toEqual(kit);
    expect(shownParts('all', kit, true, '', name)).toHaveLength(TRAY.length);
    expect(shownParts('muscles', [], false, '', name).map((p) => p.kind)).toEqual([
      'led',
      'buzzer',
      'motor'
    ]);
    expect(shownParts('all', [], false, 'MOT', name).map((p) => p.kind)).toEqual([
      'motor',
      'motor-driver'
    ]);
  });
});
