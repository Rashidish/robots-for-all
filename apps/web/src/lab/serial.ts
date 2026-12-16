// The lab's serial window (electronics lab EL-29): what the running program prints, from the
// on-screen micro:bit or a real one over USB. Text comes in pieces; these turn it into lines
// with the time each arrived and the numbers in it (up to 3, for the live graph), and into a CSV
// to save on the phone. Nothing here is sent anywhere.

/** Where the last log is kept on this phone, as CSV, for attaching to a hand-in (EL-31). */
export const SERIAL_KEY = 'rfa-lab-serial';

/** At most this many lines are kept; older ones drop off the top. */
export const SERIAL_LINES = 500;
/** At most this many numbers per line are graphed. */
export const SERIAL_SERIES = 3;

export interface SerialLine {
  /** Seconds since the log started, to 0.1 s. */
  t: number;
  text: string;
  /** The numbers in the line, at most 3: "x:12", "12, 3.5" or "(1, 2, 3)". */
  values: number[];
}

export interface SerialLog {
  lines: SerialLine[];
  /** Text after the last line break, waiting for the rest of its line. */
  rest: string;
}

export const emptyLog = (): SerialLog => ({ lines: [], rest: '' });

const NUMBER = /-?\d+(?:\.\d+)?(?:e-?\d+)?/gi;

/** The numbers in a line (at most 3); none when the line is mostly words. */
export function numbersIn(text: string): number[] {
  const found = text.match(NUMBER) ?? [];
  const words = text.replace(NUMBER, '').replace(/[\s,:;()[\]=]/g, '');
  // "Temperature 21" keeps its number; a sentence with a number in it isn't graphed.
  if (!found.length || words.length > 12) return [];
  return found.slice(0, SERIAL_SERIES).map(Number).filter(Number.isFinite);
}

/** Adds a piece of printed text that arrived `seconds` after the log started. */
export function addSerial(log: SerialLog, chunk: string, seconds: number): SerialLog {
  const parts = (log.rest + chunk.replace(/\r\n?/g, '\n')).split('\n');
  const rest = parts.pop() ?? '';
  const t = Math.round(seconds * 10) / 10;
  const added = parts.map((text) => ({ t, text, values: numbersIn(text) }));
  return { lines: [...log.lines, ...added].slice(-SERIAL_LINES), rest: rest.slice(-500) };
}

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** The log as CSV: seconds, the printed line, then each number in its own column. */
export function serialCsv(log: SerialLog, headings: { seconds: string; line: string }): string {
  const most = Math.max(0, ...log.lines.map((l) => l.values.length));
  const head = [
    headings.seconds,
    headings.line,
    ...Array.from({ length: most }, (_, i) => String(i + 1))
  ];
  const rows = log.lines.map((l) => [String(l.t), cell(l.text), ...l.values.map(String)].join(','));
  return [head.map(cell).join(','), ...rows].join('\n') + '\n';
}

/** The graph's lines: for each of up to 3 numbers, the points of the last `last` numeric lines. */
export function graphLines(
  log: SerialLog,
  width: number,
  height: number,
  last = 100
): { lines: string[]; min: number; max: number } {
  const rows = log.lines.filter((l) => l.values.length).slice(-last);
  const all = rows.flatMap((r) => r.values);
  if (!all.length) return { lines: [], min: 0, max: 0 };
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const series = Math.max(...rows.map((r) => r.values.length));
  const x = (i: number) => (rows.length < 2 ? width / 2 : (i * width) / (rows.length - 1));
  const y = (v: number) => height - ((v - min) / (max - min)) * height;
  const lines = Array.from({ length: series }, (_, s) =>
    rows
      .flatMap((r, i) => {
        const v = r.values[s];
        return v === undefined ? [] : [`${x(i).toFixed(1)},${y(v).toFixed(1)}`];
      })
      .join(' ')
  );
  return { lines, min, max };
}

/** The longest serial log kept with a snapshot or handed in (500 lines fit well inside). */
export const MAX_SERIAL_CSV = 100_000;
export const SERIAL_FILE_FORMAT = 'robot-for-all-serial';

/** The last log kept on this phone (EL-31), or null when there is none or it is too long. */
export function lastSerial(storage: Pick<Storage, 'getItem'> | null | undefined): string | null {
  try {
    const csv = storage?.getItem(SERIAL_KEY) ?? null;
    return csv && csv.length <= MAX_SERIAL_CSV ? csv : null;
  } catch {
    return null;
  }
}

/** A serial log as a hand-in file (EL-i3c): a small JSON file, like a circuit or a program. */
export function serialFile(csv: string): string {
  return JSON.stringify({ format: SERIAL_FILE_FORMAT, version: 1, csv });
}

/** The CSV in a handed-in serial log file, or null if it isn't one. */
export function readSerialFile(input: unknown): string | null {
  if (typeof input !== 'object' || input === null) return null;
  const f = input as Record<string, unknown>;
  if (f['format'] !== SERIAL_FILE_FORMAT || f['version'] !== 1) return null;
  const csv = f['csv'];
  return typeof csv === 'string' && csv.length > 0 && csv.length <= MAX_SERIAL_CSV ? csv : null;
}
