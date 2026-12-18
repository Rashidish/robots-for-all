// The part in use (board care MB-4): which parts of the micro:bit a program uses, worked out
// from its MicroPython, so the on-screen micro:bit can name them while the program runs.
export type BoardPart =
  | 'display'
  | 'button_a'
  | 'button_b'
  | 'logo'
  | 'speaker'
  | 'microphone'
  | 'motion'
  | 'compass'
  | 'temperature'
  | 'light'
  | 'radio'
  | 'pin0'
  | 'pin1'
  | 'pin2';

const FINDS: Array<[BoardPart, RegExp]> = [
  ['display', /\bdisplay\.(?!off\b|read_light_level\b)\w+/],
  ['button_a', /\bbutton_a\b/],
  ['button_b', /\bbutton_b\b/],
  ['logo', /\bpin_logo\b/],
  ['speaker', /\b(music|audio|speech|speaker)\.\w+/],
  ['microphone', /\bmicrophone\.\w+/],
  ['motion', /\baccelerometer\.\w+/],
  ['compass', /\bcompass\.\w+/],
  ['temperature', /\btemperature\(/],
  ['light', /\bdisplay\.read_light_level\(/],
  ['radio', /\bradio\.\w+/],
  ['pin0', /\bpin0\b/],
  ['pin1', /\bpin1\b/],
  ['pin2', /\bpin2\b/]
];

/** Strips comments and strings' insides so a word in a comment is not counted. */
function codeOnly(code: string): string {
  return code
    .split('\n')
    .map((line) => line.replace(/#.*$/, ''))
    .join('\n')
    .replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
}

/** The board parts a program uses, in a fixed order (display first, pins last). */
export function boardPartsUsed(code: string | null | undefined): BoardPart[] {
  if (!code) return [];
  const text = codeOnly(code);
  return FINDS.filter(([, re]) => re.test(text)).map(([part]) => part);
}

/** The translation key for a part's name; a pin's name is the pin's own marking. */
export function partNameKey(part: BoardPart): string {
  return part.startsWith('pin') ? 'board_use_pin' : `board_use_${part}`;
}

/** A pin part's number as printed on the board (0, 1, 2), else null. */
export function pinNumber(part: BoardPart): string | null {
  return part.startsWith('pin') ? part.slice(3) : null;
}
