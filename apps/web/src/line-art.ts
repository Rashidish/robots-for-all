// The gold line-art set (all pages revamp APR-6): each picture is a few paths in a 120 × 80 box,
// drawn with round 2.5 px gold strokes by LineArt.astro. Each path draws itself in separately.

export const LINE_ART_NAMES = ['mpho', 'car', 'gears', 'line-follower', 'nugget'] as const;
export type LineArtName = (typeof LINE_ART_NAMES)[number];

/** A circle as a path (so it can draw itself in like the rest). */
function ring(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

/** A gear: a ring with square teeth around it. */
function gear(cx: number, cy: number, r: number, teeth: number, turn = 0): string {
  const out: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = turn + (i * 2 * Math.PI) / teeth;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const p = (d: number) => `${(cx + c * d).toFixed(1)} ${(cy + s * d).toFixed(1)}`;
    out.push(`M${p(r)}L${p(r + 5)}`);
  }
  return `${ring(cx, cy, r)}${out.join('')}`;
}

const ART: Record<LineArtName, string[]> = {
  // Mpho drawn whole as the open-back cardboard kit rhino, facing right (shapes from the Junior
  // door art, docs/design/junior-door-art.md §3, lines only): the ground, four short legs, the
  // box body with the micro:bit standing in its open back and the "this way up" arrows, the
  // collar, the boxy head, the big horn on the snout and the small one behind, the round ear,
  // the eye and the smile.
  mpho: [
    'M28 77h72',
    'M30 64v6.5a6.5 6.5 0 0 0 13 0V64M43 64h4v6a5 5 0 0 1-4 4.6M56 64v6.5a6.5 6.5 0 0 0 13 0V64',
    'M67 41H25v19a4 4 0 0 0 4 4H67M33 60v-7m-2.5 2.5L33 53l2.5 2.5M39 60v-7m-2.5 2.5L39 53l2.5 2.5',
    'M33 41v-8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8M37.5 35.5h.01M42.5 35.5h.01M40 38.5h.01',
    'M67 34h6v33h-6zM70 42h.01M70 50h.01M70 58h.01',
    'M73 37H91c8 0 13 5 13 12v5c0 7-4 11-11 11H73',
    'M88 37c1-10 3-19 9-27 3 7 5 17 5 27M79 37c1-5 2.5-9 5.5-12 2 3 3.5 7 3.5 12',
    'M74 37c-1.5-4.5 0-8 3.5-8s5 3.5 3.5 8',
    `${ring(86, 49, 2)}M90 58q5 3 10 0`
  ],
  // The starter car base (the owner's mock-up): a flat oval base on two small wheels, with the
  // micro:bit on a tower on top.
  car: [
    'M14 50c0-6 8-9 46-9s46 3 46 9-8 9-46 9-46-3-46-9z',
    'M20 50c6 3 20 4 40 4s34-1 40-4',
    'M55 41V31h10v10M48 17h24v14H48z',
    'M54 22h.01M60 22h.01M66 22h.01M57 26h.01M63 26h.01',
    ring(51, 64, 5),
    ring(69, 64, 5),
    'M10 72H110'
  ],
  // Two gears in mesh.
  gears: [gear(44, 42, 16, 10), 'M44 42h.01', gear(81, 42, 12, 8, Math.PI / 8), 'M81 42h.01'],
  // The line follower from above: its body, two wheels, two sensors and the line.
  'line-follower': [
    'M42 16H78C82 16 84 18 84 22V48C84 52 82 54 78 54H42C38 54 36 52 36 48V22C36 18 38 16 42 16Z',
    'M30 22V46M90 22V46',
    'M53 54V60M67 54V60M53 32h.01M67 32h.01',
    'M10 70C30 70 44 64 60 64C76 64 90 70 110 70'
  ],
  // A nugget: a cut gem with two sparkles.
  nugget: [
    'M38 44L50 24H70L82 44L60 66Z',
    'M38 44H82M50 24L60 44L70 24M60 44V66',
    'M94 18V28M89 23H99M24 22V30M20 26H28'
  ]
};

export function lineArt(name: LineArtName): string[] {
  return ART[name];
}
