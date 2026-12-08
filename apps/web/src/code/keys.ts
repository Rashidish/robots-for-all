// The code keyboard bar for typing Python on a phone (python-pathway PY-3): keys a phone keyboard
// hides, indent and un-indent, and words to finish the one being typed (the micro:bit module and
// our robot calls, ADR-0008). Pure functions on the text and the caret, so they are easy to test.

/** Keys on the bar: what is typed, and where the caret ends up (from the start of it). */
export const KEYS: { text: string; caret?: number }[] = [
  { text: ':' },
  { text: '()', caret: 1 },
  { text: '=' },
  { text: '""', caret: 1 },
  { text: '#' },
  { text: '[]', caret: 1 },
  { text: 'while True:\n    ' },
  { text: 'if :', caret: 3 },
  { text: 'sleep()', caret: 6 }
];

/** Names to finish: the micro:bit module and our robot calls (as the blocks write them). */
export const WORDS = [
  'accelerometer.get_x()',
  'accelerometer.get_y()',
  'accelerometer.was_gesture()',
  'button_a.is_pressed()',
  'button_a.was_pressed()',
  'button_b.is_pressed()',
  'button_b.was_pressed()',
  'compass.heading()',
  'display.clear()',
  'display.read_light_level()',
  'display.scroll()',
  'display.set_pixel()',
  'display.show()',
  'Image.HAPPY',
  'Image.HEART',
  'Image.SAD',
  'import rfa_robot',
  'music.play()',
  'music.pitch()',
  'music.stop()',
  'radio.config()',
  'radio.on()',
  'radio.receive()',
  'radio.send()',
  'rfa_robot.line()',
  'rfa_robot.motor()',
  'rfa_robot.pen()',
  'rfa_robot.stop()',
  'rfa_robot.whisker()',
  'running_time()',
  'sleep()',
  'temperature()',
  'while True:'
] as const;

export interface Edit {
  value: string;
  /** Where the caret goes. */
  caret: number;
}

/** Types a key's text at the caret, replacing any selection. */
export function typeKey(
  value: string,
  start: number,
  end: number,
  key: { text: string; caret?: number }
): Edit {
  return {
    value: value.slice(0, start) + key.text + value.slice(end),
    caret: start + (key.caret ?? key.text.length)
  };
}

const lineStart = (value: string, at: number) => value.lastIndexOf('\n', at - 1) + 1;

/** Indents the caret's line (or every selected line) by four spaces. */
export function indent(value: string, start: number, end: number): Edit {
  const from = lineStart(value, start);
  const lines = value.slice(from, end).split('\n');
  const done = lines.map((l) => `    ${l}`).join('\n');
  return { value: value.slice(0, from) + done + value.slice(end), caret: end + 4 * lines.length };
}

/** Takes up to four spaces off the front of the caret's line (or every selected line). */
export function unindent(value: string, start: number, end: number): Edit {
  const from = lineStart(value, start);
  const lines = value.slice(from, end).split('\n');
  let removed = 0;
  const done = lines
    .map((l) => {
      const n = /^ {0,4}/.exec(l)?.[0].length ?? 0;
      removed += n;
      return l.slice(n);
    })
    .join('\n');
  return {
    value: value.slice(0, from) + done + value.slice(end),
    caret: Math.max(from, end - removed)
  };
}

/** The word being typed just before the caret, such as "disp" or "display.sc". */
export function wordAt(value: string, caret: number): string {
  return /[A-Za-z_][A-Za-z0-9_.]*$/.exec(value.slice(0, caret))?.[0] ?? '';
}

/** Up to `max` names that finish the word (two letters typed at least), best first. */
export function suggest(word: string, max = 4): string[] {
  if (word.length < 2) return [];
  const lower = word.toLowerCase();
  return WORDS.filter((w) => w.toLowerCase().startsWith(lower) && w !== word).slice(0, max);
}

/** Replaces the word before the caret with a name; the caret goes inside its brackets. */
export function complete(value: string, caret: number, name: string): Edit {
  const word = wordAt(value, caret);
  const from = caret - word.length;
  const inside = name.endsWith('()') ? name.length - 1 : name.length;
  return { value: value.slice(0, from) + name + value.slice(caret), caret: from + inside };
}

/** How many lines the text has, for the line numbers beside it. */
export function lineCount(value: string): number {
  return value.split('\n').length;
}
