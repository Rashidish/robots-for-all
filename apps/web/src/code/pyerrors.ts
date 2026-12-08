// Checks before running typed Python, and friendly words for the errors MicroPython prints
// (python-pathway PY-4). No Python runs here: a small scan of the text finds the beginner
// mistakes that stop a program before it starts (brackets, quotes, colons, indents, names), and
// a traceback from the on-screen micro:bit is turned into the same kinds of message. Each kind
// has its words in content/i18n as code_err_<kind>; "{n}" in them is the name or word involved.

export type PyErrorKind =
  | 'tabs'
  | 'unclosed_bracket'
  | 'unclosed_string'
  | 'extra_bracket'
  | 'wrong_bracket'
  | 'missing_colon'
  | 'single_equals'
  | 'else_if'
  | 'unexpected_indent'
  | 'expected_indent'
  | 'unindent_mismatch'
  | 'wrong_case'
  | 'misspelt_name'
  | 'unknown_name'
  | 'missing_import'
  | 'missing_brackets'
  | 'no_loop'
  | 'syntax'
  | 'number_text'
  | 'type_error'
  | 'value_error'
  | 'divide_zero'
  | 'index_error'
  | 'memory'
  | 'other';

export interface PyProblem {
  /** The line, from 1. */
  line: number;
  kind: PyErrorKind;
  /** The name or word the message is about, shown in place of "{n}". */
  word?: string | undefined;
  /** A tip only: the program still runs. */
  tip?: boolean;
}

const KEYWORDS = new Set(
  'False None True and as assert break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(
    ' '
  )
);
const BUILTINS =
  'print range len int str float abs min max round sum list dict tuple set bool type isinstance sorted reversed enumerate zip map filter input chr ord hex bin divmod pow any all object Exception ValueError TypeError KeyError IndexError StopIteration id hash iter next getattr setattr hasattr repr bytes bytearray format self super'.split(
    ' '
  );
/** What `from microbit import *` gives a program (MicroPython for micro:bit V2). */
const MICROBIT =
  'display button_a button_b accelerometer compass sleep running_time temperature panic reset set_volume Image pin0 pin1 pin2 pin3 pin4 pin5 pin6 pin7 pin8 pin9 pin10 pin11 pin12 pin13 pin14 pin15 pin16 pin19 pin20 pin_logo pin_speaker speaker microphone Sound SoundEvent audio i2c spi uart'.split(
    ' '
  );
/** Modules a program imports by name; ours (rfa_robot, game) are added next to main.py. */
const MODULES = 'microbit music radio random math neopixel speech time utime rfa_robot game'.split(
  ' '
);
/** Calls and values on the objects beginners use, to spot a misspelt one. */
const MEMBERS: Record<string, string[]> = {
  display: [
    'scroll',
    'show',
    'clear',
    'set_pixel',
    'get_pixel',
    'read_light_level',
    'on',
    'off',
    'is_on'
  ],
  button_a: ['is_pressed', 'was_pressed', 'get_presses'],
  button_b: ['is_pressed', 'was_pressed', 'get_presses'],
  accelerometer: [
    'get_x',
    'get_y',
    'get_z',
    'get_values',
    'current_gesture',
    'is_gesture',
    'was_gesture',
    'get_gestures'
  ],
  compass: ['heading', 'calibrate', 'is_calibrated', 'get_field_strength'],
  music: ['play', 'pitch', 'stop', 'set_tempo', 'reset'],
  radio: ['on', 'off', 'config', 'send', 'receive', 'send_bytes', 'receive_bytes', 'reset'],
  random: ['randint', 'random', 'choice', 'randrange', 'uniform', 'seed'],
  rfa_robot: ['motor', 'stop', 'line', 'whisker', 'pen']
};
/** Calls that do nothing without their brackets. */
const CALLS = new Set(
  Object.entries(MEMBERS)
    .filter(([base]) => base !== 'random')
    .flatMap(([base, names]) => names.map((name) => `${base}.${name}`))
    .concat(['sleep', 'running_time', 'temperature'])
);
const COMPOUND = /^(if|elif|else|while|for|def|try|except|finally|with|class)\b/;
const OPEN = '([{';
const CLOSE = ')]}';

interface Logical {
  line: number;
  indent: string;
  /** The code with strings as "" and no comment, continuation lines joined. */
  text: string;
}

/** Edit distance, stopping early once it is above `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = row;
  }
  return prev[b.length] ?? max + 1;
}

/** The known name a word is probably a misspelling of, if any (case first, then one or two letters). */
function closest(
  word: string,
  known: Iterable<string>
): { name: string; caseOnly: boolean } | null {
  const lower = word.toLowerCase();
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const name of known) {
    if (name === word) return null;
    if (name.toLowerCase() === lower) return { name, caseOnly: true };
    const max = word.length >= 7 ? 2 : word.length >= 4 ? 1 : 0;
    if (max === 0) continue;
    const d = distance(lower, name.toLowerCase(), max);
    if (d <= max && d < bestDistance) {
      best = name;
      bestDistance = d;
    }
  }
  return best ? { name: best, caseOnly: false } : null;
}

/**
 * Strings, comments and brackets across the whole program. Returns the logical lines, or the
 * first quote or bracket problem.
 */
function scan(source: string): Logical[] | PyProblem {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const stack: { char: string; line: number }[] = [];
  const out: Logical[] = [];
  let triple: { quote: string; line: number } | null = null;
  let current: Logical | null = null;
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index] ?? '';
    const lineNo = index + 1;
    let text = '';
    let i = 0;
    if (triple) {
      const end = raw.indexOf(triple.quote);
      if (end < 0) continue;
      i = end + 3;
      triple = null;
      text = '""';
    }
    const continuing = stack.length > 0 || current !== null;
    for (; i < raw.length; i++) {
      const c = raw[i] ?? '';
      if (c === '#') break;
      if (c === '"' || c === "'") {
        if (raw.startsWith(c.repeat(3), i)) {
          const end = raw.indexOf(c.repeat(3), i + 3);
          if (end < 0) {
            triple = { quote: c.repeat(3), line: lineNo };
            break;
          }
          i = end + 2;
          text += '""';
          continue;
        }
        let j = i + 1;
        while (j < raw.length && raw[j] !== c) j += raw[j] === '\\' ? 2 : 1;
        if (j >= raw.length) return { line: lineNo, kind: 'unclosed_string' };
        i = j;
        text += '""';
        continue;
      }
      if (OPEN.includes(c)) stack.push({ char: c, line: lineNo });
      else if (CLOSE.includes(c)) {
        const top = stack.pop();
        if (!top) return { line: lineNo, kind: 'extra_bracket', word: c };
        const want = CLOSE[OPEN.indexOf(top.char)] ?? ')';
        if (want !== c) return { line: lineNo, kind: 'wrong_bracket', word: want };
      }
      text += c;
    }
    const joinsNext = stack.length > 0 || /\\\s*$/.test(text);
    if (continuing && current) current.text += ` ${text.replace(/\\\s*$/, '').trim()}`;
    else if (text.trim() || triple) {
      current = {
        line: lineNo,
        indent: /^[ \t]*/.exec(raw)?.[0] ?? '',
        text: text.replace(/\\\s*$/, '').trim()
      };
      out.push(current);
    }
    if (!joinsNext && !triple) current = null;
  }
  if (triple) return { line: triple.line, kind: 'unclosed_string' };
  const open = stack[0];
  if (open)
    return { line: open.line, kind: 'unclosed_bracket', word: CLOSE[OPEN.indexOf(open.char)] };
  return out;
}

/** The text with everything inside brackets taken out, for looking at the statement itself. */
function outside(text: string): string {
  let depth = 0;
  let result = '';
  for (const c of text) {
    if (OPEN.includes(c)) depth++;
    if (depth === 0) result += c;
    if (CLOSE.includes(c)) depth = Math.max(0, depth - 1);
  }
  return result;
}

/** Names the program makes itself: variables, functions and their inputs, loop names, imports. */
function definedNames(lines: Logical[]): { names: Set<string>; starFrom: string[] } {
  const names = new Set<string>();
  const starFrom: string[] = [];
  const add = (list: string) =>
    list
      .split(',')
      .map(
        (n) =>
          n
            .trim()
            .split(/\s+as\s+/)
            .pop()
            ?.trim() ?? ''
      )
      .filter((n) => /^\w+$/.test(n))
      .forEach((n) => names.add(n));
  for (const { text } of lines) {
    let m: RegExpExecArray | null;
    if ((m = /^from\s+(\w+)\s+import\s+(.+)$/.exec(text))) {
      if (m[2]?.trim() === '*') starFrom.push(m[1] ?? '');
      else add(m[2]?.replace(/[()]/g, '') ?? '');
    } else if ((m = /^import\s+(.+)$/.exec(text))) add(m[1] ?? '');
    else if ((m = /^def\s+(\w+)\s*\((.*)\)/.exec(text))) {
      names.add(m[1] ?? '');
      add((m[2] ?? '').replace(/=[^,]*/g, '').replace(/\*/g, ''));
    } else if ((m = /^class\s+(\w+)/.exec(text))) names.add(m[1] ?? '');
    else if ((m = /^for\s+(.+?)\s+in\b/.exec(text))) add((m[1] ?? '').replace(/[()]/g, ''));
    else if ((m = /^(global|nonlocal)\s+(.+)$/.exec(text))) add(m[2] ?? '');
    else if ((m = /^([\w\s,]+?)\s*(?:[+\-*/%]|\/\/|\*\*)?=(?!=)/.exec(text))) add(m[1] ?? '');
    for (const as of text.matchAll(/\bas\s+(\w+)/g)) names.add(as[1] ?? '');
    for (const lambda of text.matchAll(/\blambda\s+([\w\s,]*):/g)) add(lambda[1] ?? '');
  }
  return { names, starFrom };
}

/**
 * The first mistake that would stop the program, or a tip, or null. Lines are counted from 1,
 * as the micro:bit counts them.
 */
export function checkPython(source: string): PyProblem | null {
  const scanned = scan(source);
  if (!Array.isArray(scanned)) return scanned;
  const lines = scanned;

  // Indents: tabs and spaces mixed, a missing indent after a colon, or one too many.
  const levels = [0];
  let expect = false;
  let style: 'tab' | 'space' | null = null;
  for (const { line, indent, text } of lines) {
    if (indent.includes('\t') && indent.includes(' ')) return { line, kind: 'tabs' };
    const thisStyle = indent.includes('\t') ? 'tab' : indent ? 'space' : null;
    if (thisStyle && style && thisStyle !== style) return { line, kind: 'tabs' };
    style ??= thisStyle;
    const width = indent.length;
    const top = levels[levels.length - 1] ?? 0;
    if (expect) {
      if (width <= top) return { line, kind: 'expected_indent' };
      levels.push(width);
    } else if (width > top) return { line, kind: 'unexpected_indent' };
    else if (width < top) {
      while ((levels[levels.length - 1] ?? 0) > width) levels.pop();
      if ((levels[levels.length - 1] ?? 0) !== width) return { line, kind: 'unindent_mismatch' };
    }

    // The statement itself.
    const bare = outside(text);
    const first = /^\w+/.exec(text)?.[0] ?? '';
    const capitalised = first.toLowerCase();
    if (first !== capitalised && KEYWORDS.has(capitalised) && !KEYWORDS.has(first))
      return { line, kind: 'wrong_case', word: capitalised };
    if (/^else\s+if\b/.test(text)) return { line, kind: 'else_if' };
    if (COMPOUND.test(text)) {
      if (!bare.includes(':')) return { line, kind: 'missing_colon' };
      if (/^(if|elif|while)\b/.test(text)) {
        const condition = bare.slice(first.length, bare.indexOf(':'));
        if (/(^|[^=!<>])=($|[^=])/.test(condition)) return { line, kind: 'single_equals' };
      }
    }
    if (CALLS.has(text)) return { line, kind: 'missing_brackets', word: text };
    expect = /:$/.test(bare.trim()) && !/\blambda\b[^:]*:$/.test(bare.trim());
  }
  const last = lines[lines.length - 1];
  if (expect && last) return { line: last.line, kind: 'expected_indent' };

  // Names: imports first, then a misspelt or wrongly capitalised name.
  const { names, starFrom } = definedNames(lines);
  const fromMicrobit = starFrom.includes('microbit');
  const known = new Set<string>([...BUILTINS, ...names]);
  if (fromMicrobit) MICROBIT.forEach((n) => known.add(n));
  const otherStar = starFrom.some((m) => m !== 'microbit');
  for (const { line, text } of lines) {
    if (/^(import|from)\b/.test(text)) continue;
    for (const match of text.matchAll(/(\.?)\b([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?/g)) {
      const [whole, dot, word = '', member] = match;
      // A keyword input, such as wait=False, is the called thing's name, not the program's.
      if (/^\s*=(?!=)/.test(text.slice((match.index ?? 0) + whole.length)) && !member) continue;
      if (dot || KEYWORDS.has(word) || /^\d/.test(word) || known.has(word)) {
        if (!dot && member && MEMBERS[word] && !MEMBERS[word].includes(member)) {
          const near = closest(member, MEMBERS[word]);
          if (near)
            return {
              line,
              kind: near.caseOnly ? 'wrong_case' : 'misspelt_name',
              word: `${word}.${near.name}`
            };
        }
        continue;
      }
      if (MICROBIT.includes(word) && !fromMicrobit && !otherStar)
        return { line, kind: 'missing_import', word: 'microbit' };
      if (MODULES.includes(word) && !names.has(word)) return { line, kind: 'missing_import', word };
      if (otherStar) continue;
      const lower = word.toLowerCase();
      const title = (lower[0] ?? '').toUpperCase() + lower.slice(1);
      if (KEYWORDS.has(title)) return { line, kind: 'wrong_case', word: title };
      if (KEYWORDS.has(lower)) return { line, kind: 'wrong_case', word: lower };
      const near = closest(word, known);
      if (near)
        return { line, kind: near.caseOnly ? 'wrong_case' : 'misspelt_name', word: near.name };
    }
  }

  // A tip: buttons and sensors are only read once without a loop.
  const reads = lines.find(({ text }) =>
    /\b(is_pressed|was_pressed|get_[xyz]|was_gesture|read_light_level|heading|line|whisker)\(/.test(
      text
    )
  );
  if (reads && !lines.some(({ text }) => /^while\b/.test(text)))
    return { line: reads.line, kind: 'no_loop', tip: true };
  return null;
}

/**
 * The friendly kind of a MicroPython error printed on the micro:bit's serial output, with the
 * line in main.py it came from. Null if there is no error in the text.
 */
export function explainTraceback(serial: string): PyProblem | null {
  const start = serial.lastIndexOf('Traceback (most recent call last)');
  if (start < 0) return null;
  const text = serial.slice(start);
  const lines = [...text.matchAll(/File "main\.py", line (\d+)/g)];
  const line = Number(lines[lines.length - 1]?.[1] ?? 0);
  const error = /^(\w+Error|\w+Exception|KeyboardInterrupt)(?::\s*(.*))?$/m.exec(text);
  const type = error?.[1] ?? '';
  const message = error?.[2] ?? '';
  const quoted = /'([^']+)'/.exec(message)?.[1];
  switch (type) {
    case 'NameError':
      return { line, kind: 'unknown_name', word: quoted };
    case 'AttributeError': {
      const attr = /has no attribute '([^']+)'/.exec(message)?.[1];
      return { line, kind: 'unknown_name', word: attr };
    }
    case 'IndentationError':
      return {
        line,
        kind: /unexpected/.test(message)
          ? 'unexpected_indent'
          : /unindent/.test(message)
            ? 'unindent_mismatch'
            : 'expected_indent'
      };
    case 'SyntaxError':
      return { line, kind: 'syntax' };
    case 'ImportError':
      return { line, kind: 'missing_import', word: /module named '?([\w.]+)/.exec(message)?.[1] };
    case 'TypeError':
      return /convert|str|concat/.test(message)
        ? { line, kind: 'number_text' }
        : { line, kind: 'type_error' };
    case 'ValueError':
      return { line, kind: 'value_error' };
    case 'ZeroDivisionError':
      return { line, kind: 'divide_zero' };
    case 'IndexError':
    case 'KeyError':
      return { line, kind: 'index_error' };
    case 'MemoryError':
      return { line, kind: 'memory' };
    case 'KeyboardInterrupt':
      return null;
    default:
      return { line, kind: 'other', word: type || undefined };
  }
}

/** The message for a problem: "Line 3: …", with {n} filled in from its word. */
export function describe(problem: PyProblem, t: (key: string) => string): string {
  const what = t(`code_err_${problem.kind}`).replace('{n}', problem.word ?? '');
  return problem.line > 0
    ? `${t('code_err_line').replace('{n}', String(problem.line))} ${what}`
    : what;
}
