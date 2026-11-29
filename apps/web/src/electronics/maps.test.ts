import { describe, expect, it } from 'vitest';
import { mapProblems, mapSchema, type ElectronicsMap } from './maps';

const families = ['brain', 'senses', 'muscles', 'nerves', 'power'] as const;
const map = (over: Partial<ElectronicsMap> = {}): ElectronicsMap => ({
  id: 'car',
  title: 'Car',
  alt: 'A small robot car seen from above.',
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null,
  hotspots: families.map((family, i) => ({
    n: i + 1,
    family,
    topic: family === 'nerves' ? null : 'led',
    ...(family === 'nerves' ? { planned: 'wires-connectors' } : {}),
    x: 10,
    y: 10,
    r: 20,
    alt: 'a part'
  })),
  ...over
});
const svg = (ns: (number | string)[]) =>
  `<svg>${ns.map((n) => `<text>${n}</text>`).join('')}</svg>`;
const topics = new Set(['led']);

describe('electronics maps', () => {
  it('accepts a good map, placeholders included', () => {
    expect(mapSchema.safeParse(map()).success).toBe(true);
    expect(mapProblems('car', map(), svg([1, 2, 3, 4, 5]), topics)).toEqual([]);
  });

  it('a part has a topic, or a planned one while it is a placeholder', () => {
    const bad = map();
    const first = bad.hotspots[0];
    if (first) first.planned = 'led';
    expect(mapSchema.safeParse(bad).error?.issues.map((i) => i.message)).toEqual([
      'a part has a topic, or (while it is a placeholder) a planned topic'
    ]);
  });

  it('fails on a missing topic, a missing family, mismatched callouts and words', () => {
    const m = map();
    m.hotspots = m.hotspots.filter((h) => h.family !== 'power');
    const second = m.hotspots[1];
    if (second) second.topic = 'lde';
    expect(mapProblems('cars', m, svg([1, 2, 3, 4, 'motor']), topics)).toEqual(
      [
        'maps/cars: map.json id "car" must match the folder name',
        'maps/cars: every map shows all five families; "power" is missing',
        'maps/cars: part 2: topic "lde" not found in content/electronics/',
        'maps/cars: map.svg carries words: motor'
      ].filter((p) => !p.includes('shows callouts'))
    );
    expect(mapProblems('car', map(), svg([1, 2, 3, 5, 6]), topics)).toEqual([
      'maps/car: map.svg shows callouts 1, 2, 3, 5, 6, map.json lists 1, 2, 3, 4, 5'
    ]);
  });

  it('asks for the topic once a planned one is written, and publishes only without placeholders', () => {
    expect(
      mapProblems('car', map(), svg([1, 2, 3, 4, 5]), new Set(['led', 'wires-connectors']))
    ).toEqual([
      'maps/car: part 4: "wires-connectors" is written now: set topic and remove planned'
    ]);
    expect(
      mapProblems(
        'car',
        map({ status: 'published', reviewed_by: 'A Teacher' }),
        svg([1, 2, 3, 4, 5]),
        topics
      )
    ).toEqual(['maps/car: a published map has a topic for every part (no placeholders)']);
  });

  it('numbers used twice are named', () => {
    const m = map();
    const last = m.hotspots[4];
    if (last) last.n = 1;
    expect(mapProblems('car', m, svg([1, 2, 3, 4, 1]), topics)).toEqual([
      'maps/car: callout numbers used twice: 1'
    ]);
  });
});
