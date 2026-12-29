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
  // Mpho: the open-back cardboard rhino, horn up, the micro:bit standing in its back.
  mpho: [
    'M24 52C24 40 34 33 48 33H52M70 33C80 33 88 37 93 44L101 46L108 37L106 50C105 56 100 59 94 59H30C26 59 24 56 24 52Z',
    'M52 33V19H70V33',
    'M57 25.5h.01M65 25.5h.01M58 29.5h6',
    'M34 59V68M44 59V68M80 59V68M90 59V68',
    'M90 41L92 34L96 42M97.5 50h.01M24 46L17 42'
  ],
  // The starter car: the cardboard base, the micro:bit on top and two wheels.
  car: [
    'M18 52H102V40C102 36 99 34 95 34H25C21 34 18 36 18 40Z',
    'M46 34V22H74V34M54 27h.01M66 27h.01',
    `${ring(38, 60, 10)}M38 60h.01`,
    `${ring(82, 60, 10)}M82 60h.01`,
    'M8 72H112'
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
