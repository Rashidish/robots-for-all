// AI Lab models in programs (docs/specs/ai-lab.md AI-4, AI-7): a trained model travels inside the
// program as numbers and class names only (AI Lab §9), and its blocks (*when the AI sees*, *the
// AI's guess*, *how sure it is*, *sure enough at*) run it on the micro:bit through rfa_ai.py.
// The maths is the same as apps/web/src/ai/model.ts: each number is scaled the way the model was
// trained, the closest class average wins, and certainty is one over the distance squared.
import { ICON_NAMES } from './icons';

/** The trainers whose models can sit in a program (apps/web/src/ai/trainers.ts). */
export const AI_KINDS = [
  'movement',
  'drawing',
  'words',
  'sensors',
  'prediction',
  'sound',
  'camera'
] as const;
export type AiKind = (typeof AI_KINDS)[number];

/** Models the micro:bit can feed by itself; the others need the phone (AI-14, AI-d). */
export const AI_ON_MICROBIT: readonly AiKind[] = ['movement', 'sensors'];

/** Class ids, as the *when the AI sees* block stores them. */
export const AI_CLASS_IDS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const;
export const AI_MAX_NAME = 24;
export const AI_MAX_FEATURES = 64;

export interface AiProgramClass {
  id: (typeof AI_CLASS_IDS)[number];
  name: string;
  picture: string;
}

/** A model as a program carries it: what it needs to guess, nothing about the examples. */
export interface AiProgramModel {
  kind: AiKind;
  classes: AiProgramClass[];
  mean: number[];
  scale: number[];
  centres: number[][];
  spread: number;
}

/** Movement samples: 25 readings 20 ms apart (half a second), a guess every 5 readings. */
export const MOTION_WINDOW = 25;
export const MOTION_STEP = 5;
export const MOTION_PAUSE_MS = 20;

/**
 * A movement's numbers (AI-7), the same on the phone and on the micro:bit: for each of x, y and
 * z (in milli-g, as the micro:bit gives them), the average and how much it wobbles, in g.
 */
export function motionFeatures(samples: readonly (readonly [number, number, number])[]): number[] {
  const n = samples.length || 1;
  const means: number[] = [];
  const sds: number[] = [];
  for (let a = 0; a < 3; a++) {
    const m = samples.reduce((t, s) => t + (s[a] ?? 0), 0) / n;
    const v = samples.reduce((t, s) => t + ((s[a] ?? 0) - m) ** 2, 0) / n;
    means.push(m / 1000);
    sds.push(Math.sqrt(v) / 1000);
  }
  return [...means, ...sds];
}

/**
 * One reading from a micro:bit, as the sensor sender prints it (AI-7, AI-10): acceleration x, y
 * and z (milli-g), light (0–255), temperature (°C), loudness (0–255, a level from the micro:bit V2's
 * microphone, never a recording; 0 on a V1), magnet strength (nano-tesla) and buttons A and B (0 or 1).
 */
export type Reading = [number, number, number, number, number, number, number, number, number];
export const READING_COUNT = 9;
const READING = /^\s*rfa:(-?\d{1,7}(?:,-?\d{1,7}){8})\s*$/;
/** The sender's once-a-connection line of I2C addresses (IR-8c2): "rfa-i2c:25,64". */
const CHIPS = /^\s*rfa-i2c:((?:\d{1,3}(?:,\d{1,3}){0,15})?)\s*$/;

/**
 * Reads the sender's serial text as it arrives (in pieces): the readings in the whole lines so
 * far, the I2C addresses when the sender listed them (`chips`), and the unfinished end to keep
 * for next time. Other lines are ignored; a runaway line without an end is dropped.
 */
export function readSensorLines(
  kept: string,
  chunk: string
): { readings: Reading[]; rest: string; chips?: number[] } {
  const lines = (kept + chunk).split(/\r?\n/);
  let rest = lines.pop() ?? '';
  if (rest.length > 200) rest = '';
  const readings: Reading[] = [];
  let chips: number[] | undefined;
  for (const line of lines) {
    const m = READING.exec(line);
    if (m?.[1]) readings.push(m[1].split(',').map(Number) as Reading);
    const c = CHIPS.exec(line);
    if (c) chips = (c[1] ? c[1].split(',').map(Number) : []).filter((a) => a >= 8 && a <= 119);
  }
  return chips ? { readings, rest, chips } : { readings, rest };
}

/**
 * The sensors trainer's numbers (AI-10), the same on the phone and on the micro:bit: over half a
 * second of readings, the average light, temperature, loudness, magnet strength and how much of
 * the time each button was held, each scaled to about 0–1.
 */
export function sensorFeatures(readings: readonly Reading[]): number[] {
  const n = readings.length || 1;
  const avg = (i: number) => readings.reduce((t, r) => t + (r[i] ?? 0), 0) / n;
  return [avg(3) / 255, avg(4) / 40, avg(5) / 255, avg(6) / 100000, avg(7), avg(8)];
}

const NAME = /^[\p{L}\p{N} _'-]+$/u;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const numbers = (v: unknown, length?: number): v is number[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.length <= AI_MAX_FEATURES &&
  (length === undefined || v.length === length) &&
  v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e9);

/** Checks an untrusted model from a program file; returns a clean copy or throws. */
export function parseAiModel(input: unknown): AiProgramModel {
  const fail = (why: string): never => {
    throw new Error(`ai: ${why}`);
  };
  if (!isObject(input)) return fail('expected an object');
  for (const key of Object.keys(input)) {
    if (!['kind', 'classes', 'mean', 'scale', 'centres', 'spread'].includes(key))
      fail(`unknown field "${key}"`);
  }
  const kind = input['kind'];
  if (!(AI_KINDS as readonly unknown[]).includes(kind)) fail('unknown kind');
  const raw = input['classes'];
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > AI_CLASS_IDS.length)
    fail('two to six classes');
  const classes = (raw as unknown[]).map((c, i): AiProgramClass => {
    if (!isObject(c)) return fail('class is not an object');
    const name = c['name'];
    const picture = c['picture'];
    if (c['id'] !== AI_CLASS_IDS[i]) fail('classes are c1, c2 and so on');
    if (typeof name !== 'string' || !name.trim() || name.length > AI_MAX_NAME || !NAME.test(name))
      fail('class names use letters, numbers and spaces');
    if (typeof picture !== 'string' || !(ICON_NAMES as readonly string[]).includes(picture))
      fail('unknown picture');
    return { id: AI_CLASS_IDS[i] ?? 'c1', name: String(name), picture: String(picture) };
  });
  const mean = input['mean'];
  if (!numbers(mean)) return fail('bad numbers');
  const scale = input['scale'];
  if (!numbers(scale, mean.length) || scale.some((s) => s <= 0)) return fail('bad numbers');
  const centres = input['centres'];
  if (
    !Array.isArray(centres) ||
    centres.length !== classes.length ||
    !centres.every((c) => numbers(c, mean.length))
  )
    return fail('bad numbers');
  const spread = input['spread'];
  if (typeof spread !== 'number' || !Number.isFinite(spread) || spread <= 0 || spread > 1e9)
    return fail('bad numbers');
  return {
    kind: kind as AiKind,
    classes,
    mean: [...mean],
    scale: [...scale],
    centres: (centres as number[][]).map((c) => [...c]),
    spread
  };
}

/** The same guess the micro:bit makes: the class index, or -1 below *sure enough*, and how sure. */
export function aiGuess(
  model: AiProgramModel,
  features: readonly number[],
  sureAt = 70
): { index: number; sure: number } {
  const w = model.centres.map((c) => {
    let d = 0;
    for (let i = 0; i < model.mean.length; i++) {
      const x = ((features[i] ?? 0) - (model.mean[i] ?? 0)) / (model.scale[i] ?? 1) - (c[i] ?? 0);
      d += x * x;
    }
    return 1 / (d / (model.spread * model.spread) + 0.01);
  });
  const total = w.reduce((a, b) => a + b, 0);
  let best = 0;
  for (let i = 1; i < w.length; i++) if ((w[i] ?? 0) > (w[best] ?? 0)) best = i;
  const sure = Math.floor((100 * (w[best] ?? 0)) / total);
  return { index: sure >= sureAt ? best : -1, sure };
}

/** Short numbers for main.py: six significant figures are plenty for a guess. */
const short = (n: number): string => String(Number(n.toPrecision(6)));
const list = (xs: readonly number[]): string => `[${xs.map(short).join(', ')}]`;

/** The line in main.py that loads the model (names are written as safe Python strings). */
export function aiSetupLine(model: AiProgramModel, quote: (s: string) => string): string {
  return (
    `rfa_ai.setup(${quote(model.kind)}, [${model.classes.map((c) => quote(c.name)).join(', ')}], ` +
    `${list(model.mean)}, ${list(model.scale)}, [${model.centres.map(list).join(', ')}], ` +
    `${short(model.spread)})`
  );
}

/** rfa_ai.py: runs the model on the micro:bit (added next to main.py when a program uses it). */
export const AI_PY = `# rfa_ai.py - Robots For All AI Lab: runs a trained model on the micro:bit.
# The model keeps the average of each group's examples; the closest group wins (AI Lab AI-4).
from microbit import accelerometer, button_a, button_b, compass, display, running_time
from microbit import temperature, uart

try:
    from microbit import microphone
except ImportError:
    microphone = None

WINDOW = ${MOTION_WINDOW}
STEP = ${MOTION_STEP}
PAUSE = ${MOTION_PAUSE_MS}

kind = ""
names = []
sure_at = 70
sure = 0
seen = -1
event = 0
_mean = []
_scale = []
_centres = []
_spread = 1
_buf = []
_last = -PAUSE
_new = 0
_line = b""


def setup(k, n, mean, scale, centres, spread):
    global kind, names, _mean, _scale, _centres, _spread
    kind = k
    names = n
    _mean = mean
    _scale = scale
    _centres = centres
    _spread = spread


def motion(samples):
    n = len(samples)
    means = []
    sds = []
    for a in range(3):
        m = sum(s[a] for s in samples) / n
        v = sum((s[a] - m) ** 2 for s in samples) / n
        means.append(m / 1000)
        sds.append(v ** 0.5 / 1000)
    return means + sds


def read():
    s = microphone.sound_level() if microphone else 0
    return (
        accelerometer.get_x(),
        accelerometer.get_y(),
        accelerometer.get_z(),
        display.read_light_level(),
        temperature(),
        s,
        compass.get_field_strength(),
        1 if button_a.is_pressed() else 0,
        1 if button_b.is_pressed() else 0,
    )


def sensors(samples):
    n = len(samples)
    out = []
    for i, k in ((3, 255), (4, 40), (5, 255), (6, 100000), (7, 1), (8, 1)):
        out.append(sum(s[i] for s in samples) / n / k)
    return out


_chips = False


def send():
    global _chips
    if not _chips:
        # Once a connection: the I2C addresses on the board's pins, so the phone can tell
        # which expansion board is plugged in (impact reporting IR-8c2). Only numbers.
        _chips = True
        try:
            from microbit import i2c

            print("rfa-i2c:" + ",".join(str(a) for a in i2c.scan()))
        except Exception:
            pass
    print("rfa:" + ",".join(str(int(v)) for v in read()))


def classify(features):
    global sure, seen, event
    w = []
    for c in _centres:
        d = 0
        for i in range(len(_mean)):
            x = (features[i] - _mean[i]) / _scale[i] - c[i]
            d += x * x
        w.append(1 / (d / (_spread * _spread) + 0.01))
    best = 0
    for i in range(len(w)):
        if w[i] > w[best]:
            best = i
    sure = int(100 * w[best] / sum(w))
    now = best if sure >= sure_at else -1
    if now != seen:
        seen = now
        if now >= 0:
            event += 1


def heard(text):
    # The phone runs the model and sends what it sees (AI-14): "ai:<group>,<how sure>".
    global sure, seen, event
    if not text.startswith("ai:"):
        return
    try:
        i, s = text[3:].split(",")
        i = int(i)
        s = int(s)
    except ValueError:
        return
    sure = max(0, min(100, s))
    now = i if 0 <= i < len(names) and sure >= sure_at else -1
    if now != seen:
        seen = now
        if now >= 0:
            event += 1


def listen():
    global _line
    while uart.any():
        b = uart.read(1)
        if not b:
            return
        if b == b"\\n":
            heard(str(_line, "utf-8"))
            _line = b""
        elif len(_line) < 40:
            _line += b


def tick():
    global _last, _new
    if not names:
        return
    if kind not in ("movement", "sensors"):
        listen()
        return
    if not _centres:
        return
    t = running_time()
    if t - _last < PAUSE:
        return
    _last = t
    if kind == "movement":
        _buf.append((accelerometer.get_x(), accelerometer.get_y(), accelerometer.get_z()))
    else:
        _buf.append(read())
    if len(_buf) > WINDOW:
        _buf.pop(0)
    _new += 1
    if len(_buf) == WINDOW and _new >= STEP:
        _new = 0
        classify(motion(_buf) if kind == "movement" else sensors(_buf))


def guess():
    tick()
    return names[seen] if seen >= 0 else ""


def how_sure():
    tick()
    return sure


def set_sure(n):
    global sure_at
    sure_at = max(0, min(100, n))
`;
