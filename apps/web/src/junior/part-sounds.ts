// Ready-made sounds for the Junior part cards (robot-parts-next spec §5): short tunes made by the
// browser, never recorded. Each is a few notes: [from Hz, to Hz, wave, milliseconds].
export type Note = [number, number, OscillatorType, number];

export const PART_SOUNDS = {
  roll: [[140, 90, 'triangle', 450]],
  click: [
    [700, 500, 'square', 60],
    [0, 0, 'sine', 80],
    [500, 700, 'square', 60]
  ],
  ratchet: Array.from({ length: 6 }, (): Note => [900, 700, 'square', 40]).flatMap((n) => [
    n,
    [0, 0, 'sine', 40] as Note
  ]),
  boing: [
    [180, 620, 'sine', 180],
    [620, 260, 'sine', 260]
  ],
  hum: [[120, 120, 'sine', 500]],
  ding: [[1320, 1320, 'sine', 400]],
  whirr: [[150, 420, 'sawtooth', 600]],
  press: [[950, 950, 'square', 50]]
} satisfies Record<string, Note[]>;

export type PartSound = keyof typeof PART_SOUNDS;
export const SOUND_NAMES = Object.keys(PART_SOUNDS) as PartSound[];

/** How long a sound lasts, in milliseconds. */
export const soundLength = (sound: PartSound): number =>
  PART_SOUNDS[sound].reduce((t, n) => t + n[3], 0);
