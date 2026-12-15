// Try it (machines spec §14, TI-2, TI-3): the engine behind the interactive machine on each
// Machines topic. A machine is data (content/machines/<id>/try-it.json): its kind and a slider for
// each number that matters. This file works out, for any slider values and time, where every
// part is (shapes to draw, in millimetres at true scale) and what to measure, with correct
// physics plainly bounded: losses (friction, slipping belts) are ignored, and the page says so.
// Pure TypeScript, no DOM. Words live in the site's translations, never here.

export const TRY_IT_FORMAT = 'robot-for-all-try-it';
export const TRY_IT_VERSION = 1;

/** The kinds of moving machine the engine knows (a new kind needs code; a new machine doesn't). */
export const KINDS = [
  'gear-train',
  'crank-slider',
  'four-bar',
  'cam',
  'pulley',
  'geneva',
  'geared-crank',
  'rack',
  'worm',
  'planetary',
  'ratchet',
  'lever',
  'wheel-axle',
  'scissor',
  'u-joint',
  'flywheel',
  'spring',
  'damper',
  'bearing',
  'bushing',
  'thrust-washer',
  'collar',
  'key',
  'thread'
] as const;
export type Kind = (typeof KINDS)[number];

export type Unit = 'rpm' | 'teeth' | 'mm' | 'slots' | 'switch' | 'count' | 'deg' | 'g';

/** A number the learner can change: its widest allowed range (a machine narrows it). */
export interface ParamDef {
  id: string;
  min: number;
  max: number;
  step: number;
  unit: Unit;
}

/** What a machine can be asked to predict before Start (TI-5), with its possible answers. */
export type Prediction =
  'direction' | 'speed' | 'stroke' | 'turns-fully' | 'effort' | 'coast' | 'holds' | 'turns';
export const ANSWERS: Record<Prediction, readonly string[]> = {
  direction: ['same', 'opposite'],
  effort: ['more', 'less'],
  coast: ['longer', 'shorter'],
  holds: ['yes', 'no'],
  turns: ['more', 'fewer'],
  speed: ['faster', 'slower', 'same'],
  stroke: ['longer', 'shorter'],
  'turns-fully': ['yes', 'no']
};

interface KindDef {
  params: ParamDef[];
  measures: string[];
  /** Measures that don't change while the machine turns: the ones a challenge can ask for. */
  steady: string[];
  predictions: Prediction[];
}

const RPM: ParamDef = { id: 'rpm', min: 1, max: 120, step: 1, unit: 'rpm' };

export const KIND_DEFS: Record<Kind, KindDef> = {
  'gear-train': {
    // A simple train of up to four gears in a row; gear 3 and 4 are left out at 0 teeth.
    params: [
      RPM,
      { id: 't1', min: 8, max: 60, step: 1, unit: 'teeth' },
      { id: 't2', min: 8, max: 60, step: 1, unit: 'teeth' },
      { id: 't3', min: 0, max: 60, step: 1, unit: 'teeth' },
      { id: 't4', min: 0, max: 60, step: 1, unit: 'teeth' }
    ],
    measures: ['gears', 'ratio', 'outputRpm', 'sameWay', 'torqueGain', 'inputTurns'],
    steady: ['gears', 'ratio', 'outputRpm', 'sameWay', 'torqueGain'],
    predictions: ['direction', 'speed']
  },
  'crank-slider': {
    params: [
      RPM,
      { id: 'crank', min: 10, max: 80, step: 1, unit: 'mm' },
      { id: 'rod', min: 20, max: 200, step: 1, unit: 'mm' }
    ],
    measures: ['position', 'speed', 'stroke', 'angle'],
    steady: ['stroke'],
    predictions: ['stroke']
  },
  'four-bar': {
    params: [
      RPM,
      { id: 'ground', min: 20, max: 200, step: 1, unit: 'mm' },
      { id: 'crank', min: 10, max: 150, step: 1, unit: 'mm' },
      { id: 'coupler', min: 20, max: 200, step: 1, unit: 'mm' },
      { id: 'rocker', min: 20, max: 200, step: 1, unit: 'mm' }
    ],
    measures: ['angle', 'rockerAngle', 'swing', 'turnsFully'],
    steady: ['swing', 'turnsFully'],
    predictions: ['turns-fully']
  },
  cam: {
    // A round cam turning off its centre (an eccentric), lifting a flat follower.
    params: [
      RPM,
      { id: 'radius', min: 10, max: 60, step: 1, unit: 'mm' },
      { id: 'offset', min: 0, max: 30, step: 1, unit: 'mm' }
    ],
    measures: ['lift', 'rise', 'angle'],
    steady: ['rise'],
    predictions: ['stroke']
  },
  pulley: {
    params: [
      RPM,
      { id: 'd1', min: 10, max: 120, step: 1, unit: 'mm' },
      { id: 'd2', min: 10, max: 120, step: 1, unit: 'mm' },
      { id: 'centres', min: 60, max: 300, step: 1, unit: 'mm' },
      { id: 'crossed', min: 0, max: 1, step: 1, unit: 'switch' }
    ],
    measures: ['ratio', 'outputRpm', 'sameWay', 'beltSpeed', 'beltLength'],
    steady: ['ratio', 'outputRpm', 'sameWay', 'beltSpeed', 'beltLength'],
    predictions: ['direction', 'speed']
  },
  geneva: {
    params: [
      RPM,
      { id: 'slots', min: 3, max: 8, step: 1, unit: 'slots' },
      { id: 'arm', min: 15, max: 60, step: 1, unit: 'mm' }
    ],
    measures: ['index', 'stepAngle', 'moving', 'dwell', 'steps'],
    steady: ['stepAngle', 'dwell'],
    predictions: ['speed']
  },
  'geared-crank': {
    // A motor's gear drives a gear on the crank's shaft; the crank pushes a slider.
    params: [
      RPM,
      { id: 't1', min: 8, max: 60, step: 1, unit: 'teeth' },
      { id: 't2', min: 8, max: 60, step: 1, unit: 'teeth' },
      { id: 'crank', min: 10, max: 60, step: 1, unit: 'mm' },
      { id: 'rod', min: 20, max: 200, step: 1, unit: 'mm' }
    ],
    measures: ['crankRpm', 'strokesPerMinute', 'position', 'speed', 'stroke'],
    steady: ['crankRpm', 'strokesPerMinute', 'stroke'],
    predictions: ['speed', 'stroke']
  },
  rack: {
    // A pinion (a small gear) turning a rack (a straight bar of teeth) along.
    params: [RPM, { id: 'teeth', min: 8, max: 40, step: 1, unit: 'teeth' }],
    measures: ['travelPerTurn', 'rackSpeed', 'travelled'],
    steady: ['travelPerTurn', 'rackSpeed'],
    predictions: ['speed']
  },
  worm: {
    // A worm (a screw) turning a worm wheel; one start moves the wheel one tooth a turn.
    params: [
      RPM,
      { id: 'starts', min: 1, max: 4, step: 1, unit: 'count' },
      { id: 'teeth', min: 10, max: 60, step: 1, unit: 'teeth' }
    ],
    measures: ['ratio', 'outputRpm', 'torqueGain', 'inputTurns'],
    steady: ['ratio', 'outputRpm', 'torqueGain'],
    predictions: ['speed']
  },
  planetary: {
    // A sun gear driving three planets inside a fixed ring gear; the planets' carrier is the output.
    params: [
      RPM,
      { id: 'sun', min: 8, max: 40, step: 1, unit: 'teeth' },
      { id: 'planet', min: 8, max: 30, step: 1, unit: 'teeth' }
    ],
    measures: ['ring', 'ratio', 'outputRpm', 'sameWay', 'torqueGain'],
    steady: ['ring', 'ratio', 'outputRpm', 'sameWay', 'torqueGain'],
    predictions: ['speed', 'direction']
  },
  ratchet: {
    // A crank rocks an arm through `swing` degrees; its pawl pushes the wheel on by whole teeth
    // on the forward stroke, and a second pawl holds it still on the way back.
    params: [
      RPM,
      { id: 'teeth', min: 6, max: 40, step: 1, unit: 'teeth' },
      { id: 'swing', min: 10, max: 90, step: 1, unit: 'deg' }
    ],
    measures: ['toothAngle', 'teethPerSwing', 'stepAngle', 'outputRpm', 'wheelAngle'],
    steady: ['toothAngle', 'teethPerSwing', 'stepAngle', 'outputRpm'],
    predictions: ['speed']
  },
  lever: {
    // A beam on a pivot (first class): a crank pushes the effort end down and up; the load rises.
    params: [
      RPM,
      { id: 'effort', min: 20, max: 150, step: 1, unit: 'mm' },
      { id: 'load', min: 20, max: 150, step: 1, unit: 'mm' },
      { id: 'weight', min: 50, max: 1000, step: 50, unit: 'g' }
    ],
    measures: ['advantage', 'push', 'loadMoves', 'loadHeight'],
    steady: ['advantage', 'push', 'loadMoves'],
    predictions: ['effort']
  },
  'wheel-axle': {
    // A winch: turning the big wheel winds a rope round the thin axle, lifting a load.
    params: [
      RPM,
      { id: 'wheel', min: 40, max: 200, step: 1, unit: 'mm' },
      { id: 'axle', min: 6, max: 60, step: 1, unit: 'mm' },
      { id: 'weight', min: 50, max: 1000, step: 50, unit: 'g' }
    ],
    measures: ['advantage', 'push', 'ropeSpeed', 'lifted'],
    steady: ['advantage', 'push', 'ropeSpeed'],
    predictions: ['effort']
  },
  scissor: {
    // Crossed arms in stages; a crank slides one foot in and out, and the platform goes up and down.
    params: [
      RPM,
      { id: 'stages', min: 1, max: 5, step: 1, unit: 'count' },
      { id: 'arms', min: 40, max: 150, step: 1, unit: 'mm' },
      { id: 'crank', min: 5, max: 40, step: 1, unit: 'mm' }
    ],
    measures: ['height', 'maxHeight', 'liftRange', 'liftPerMm'],
    steady: ['maxHeight', 'liftRange', 'liftPerMm'],
    predictions: ['stroke']
  },
  'u-joint': {
    // A universal joint (Hooke's joint) joining two shafts at an angle.
    params: [RPM, { id: 'angle', min: 0, max: 45, step: 1, unit: 'deg' }],
    measures: ['outputRpm', 'minRpm', 'maxRpm', 'speedNow', 'lag'],
    steady: ['outputRpm', 'minRpm', 'maxRpm'],
    predictions: ['speed']
  },
  flywheel: {
    // A motor gives the flywheel a push of energy once a turn; friction takes the same back.
    params: [
      RPM,
      { id: 'diameter', min: 40, max: 200, step: 1, unit: 'mm' },
      { id: 'mass', min: 50, max: 1000, step: 50, unit: 'g' },
      { id: 'kick', min: 0.1, max: 5, step: 0.1, unit: 'count' }
    ],
    measures: ['energy', 'wobble', 'coastTurns', 'flywheelRpm'],
    steady: ['energy', 'wobble', 'coastTurns'],
    predictions: ['coast']
  },
  spring: {
    // A weight hangs on a spring; a crank moves the spring's top up and down.
    params: [
      RPM,
      { id: 'stiffness', min: 20, max: 200, step: 1, unit: 'count' },
      { id: 'weight', min: 100, max: 1000, step: 50, unit: 'g' },
      { id: 'shake', min: 2, max: 20, step: 1, unit: 'mm' }
    ],
    measures: ['stretch', 'naturalBpm', 'amplitude', 'bob'],
    steady: ['stretch', 'naturalBpm', 'amplitude'],
    predictions: ['stroke']
  },
  damper: {
    // The same, with a damper beside the spring soaking up the bounce.
    params: [
      RPM,
      { id: 'stiffness', min: 20, max: 200, step: 1, unit: 'count' },
      { id: 'weight', min: 100, max: 1000, step: 50, unit: 'g' },
      { id: 'shake', min: 2, max: 20, step: 1, unit: 'mm' },
      { id: 'damping', min: 5, max: 100, step: 5, unit: 'count' }
    ],
    measures: ['naturalBpm', 'amplitude', 'peakAmplitude', 'bob'],
    steady: ['naturalBpm', 'amplitude', 'peakAmplitude'],
    predictions: ['stroke']
  },
  // Feel the difference (§14.1): each compares a machine with and without the part.
  bearing: {
    // A wheel spun up and let go: how long it spins on a ball bearing, or rubbing in a card hole.
    params: [
      RPM,
      { id: 'diameter', min: 40, max: 200, step: 1, unit: 'mm' },
      { id: 'bearing', min: 0, max: 1, step: 1, unit: 'switch' }
    ],
    measures: ['spinSeconds', 'coastTurns', 'wheelRpm'],
    steady: ['spinSeconds', 'coastTurns'],
    predictions: ['coast']
  },
  bushing: {
    // The same wheel, its skewer in a straw bushing or rubbing straight in the card.
    params: [
      RPM,
      { id: 'diameter', min: 40, max: 200, step: 1, unit: 'mm' },
      { id: 'bushing', min: 0, max: 1, step: 1, unit: 'switch' }
    ],
    measures: ['spinSeconds', 'coastTurns', 'wheelRpm'],
    steady: ['spinSeconds', 'coastTurns'],
    predictions: ['coast']
  },
  'thrust-washer': {
    // A turntable pressing down on its base: a smooth washer between them, or card on card.
    params: [
      RPM,
      { id: 'weight', min: 100, max: 1000, step: 50, unit: 'g' },
      { id: 'washer', min: 0, max: 1, step: 1, unit: 'switch' }
    ],
    measures: ['push'],
    steady: ['push'],
    predictions: ['effort']
  },
  collar: {
    // A wheel on its axle, pushed sideways: held by a snug hole alone, or by a collar too.
    params: [
      RPM,
      { id: 'side', min: 0, max: 500, step: 10, unit: 'g' },
      { id: 'collar', min: 0, max: 1, step: 1, unit: 'switch' }
    ],
    measures: ['holds', 'spare', 'drift'],
    steady: ['holds', 'spare'],
    predictions: ['holds']
  },
  key: {
    // A winch drum on a turning axle: held by grip alone, or by a key through both.
    params: [
      RPM,
      { id: 'weight', min: 50, max: 1000, step: 50, unit: 'g' },
      { id: 'key', min: 0, max: 1, step: 1, unit: 'switch' }
    ],
    measures: ['holds', 'spare', 'lifted'],
    steady: ['holds', 'spare'],
    predictions: ['holds']
  },
  thread: {
    // A nut turned along a bolt: each turn moves it on by the thread's pitch.
    params: [RPM, { id: 'pitch', min: 0.5, max: 3, step: 0.25, unit: 'mm' }],
    measures: ['turnsPerCm', 'nutSpeed', 'travelled'],
    steady: ['turnsPerCm', 'nutSpeed'],
    predictions: ['turns']
  }
};

/** One slider on a machine: one of its kind's numbers, with this machine's range and start. */
export interface Slider {
  id: string;
  min: number;
  max: number;
  value: number;
}

/** A machine in a topic's try-it.json. */
export interface Machine {
  id: string;
  kind: Kind;
  sliders: Slider[];
  /** The one big slider Junior learners get (TI-4). */
  junior: string;
  /** The question asked before Start (TI-5); one of the kind's predictions. */
  predict: Prediction;
  /** The slider the prediction is about (its value goes up by this much on Start, if set). */
  change?: { slider: string; to: number };
}

export interface TryItFile {
  format: typeof TRY_IT_FORMAT;
  version: number;
  status: 'draft' | 'in_review' | 'published';
  /** Who approved it in the back office's topic review (TI-17); required to publish. */
  reviewed_by: string | null;
  machines: Machine[];
  /** 3 to 5 named challenges once published (TI-9); fewer while it is written. */
  challenges?: Challenge[];
}

export type Level = 'junior' | 'middle' | 'senior';
export const LEVEL_IDS: readonly Level[] = ['junior', 'middle', 'senior'];

/**
 * A named challenge (TI-9 to TI-13): make one of a machine's steady measures hit a target drawn
 * from `targets` (TI-10), within `margin` (a share of the target; 0 means exactly). Its words are
 * in the site's translations: tryit_ch_<id>_name, _goal (with {n}, the target), _hint_one…
 */
export interface Challenge {
  id: string;
  machine: string;
  measure: string;
  targets: number[];
  margin?: number;
  /** Show the target as a percentage (0.75 → 75). */
  percent?: boolean;
  /** The levels it's offered at; at Junior only the machine's junior slider moves. */
  levels: Level[];
  /** How many hints it has (1 to 3), shown after two tries (TI-13). */
  hints: number;
  /** Solved within this many slider changes earns the second star (TI-12). */
  changes: number;
  /** Slider values the challenge starts from, when not the machine's own. */
  start?: Record<string, number>;
}

export const DEFAULT_MARGIN = 0.05;
export const MAX_CHALLENGES = 5;
const HINT_WORDS = ['one', 'two', 'three'] as const;

/** At most this many machines in one topic's Try it. */
export const MAX_MACHINES = 3;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Problems with a try-it.json file, each with the path to it; none means it is fine. */
export function tryItProblems(raw: unknown): string[] {
  const out: string[] = [];
  if (!isObj(raw)) return ['the file is not an object'];
  if (raw['format'] !== TRY_IT_FORMAT) out.push(`format: must be "${TRY_IT_FORMAT}"`);
  if (raw['version'] !== TRY_IT_VERSION) out.push(`version: must be ${TRY_IT_VERSION}`);
  if (!['draft', 'in_review', 'published'].includes(String(raw['status'])))
    out.push('status: draft, in_review or published');
  const by = raw['reviewed_by'];
  if (by !== null && (typeof by !== 'string' || !by.trim()))
    out.push("reviewed_by: null, or the reviewer's name");
  else if (raw['status'] === 'published' && by === null)
    out.push('reviewed_by: a published Try it names its reviewer');
  const machines = raw['machines'];
  if (!Array.isArray(machines) || machines.length < 1 || machines.length > MAX_MACHINES) {
    out.push(`machines: 1 to ${MAX_MACHINES}`);
    return out;
  }
  const ids = new Set<string>();
  machines.forEach((m, i) => {
    const at = `machines[${i}]`;
    if (!isObj(m)) return void out.push(`${at}: not an object`);
    const id = m['id'];
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(id))
      out.push(`${at}.id: lower-case letters, digits and hyphens`);
    else if (ids.has(id)) out.push(`${at}.id: "${id}" is used twice`);
    else ids.add(id);
    const kind = m['kind'];
    if (!KINDS.includes(kind as Kind))
      return void out.push(`${at}.kind: one of ${KINDS.join(', ')}`);
    const def = KIND_DEFS[kind as Kind];
    const sliders = m['sliders'];
    if (!Array.isArray(sliders)) return void out.push(`${at}.sliders: a list`);
    const seen = new Set<string>();
    sliders.forEach((s, j) => {
      const sat = `${at}.sliders[${j}]`;
      if (!isObj(s)) return void out.push(`${sat}: not an object`);
      const p = def.params.find((d) => d.id === s['id']);
      if (!p) return void out.push(`${sat}.id: one of ${def.params.map((d) => d.id).join(', ')}`);
      if (seen.has(p.id)) out.push(`${sat}.id: "${p.id}" is used twice`);
      seen.add(p.id);
      const [min, max, value] = [s['min'], s['max'], s['value']];
      if (typeof min !== 'number' || typeof max !== 'number' || typeof value !== 'number')
        return void out.push(`${sat}: min, max and value are numbers`);
      if (min < p.min || max > p.max || min > max)
        out.push(`${sat}: min and max inside ${p.min} to ${p.max}, min not above max`);
      if (value < min || value > max) out.push(`${sat}.value: between min and max`);
      if (!onStep(min, p) || !onStep(max, p) || !onStep(value, p))
        out.push(`${sat}: whole steps of ${p.step}`);
    });
    for (const p of def.params)
      if (!seen.has(p.id)) out.push(`${at}.sliders: "${p.id}" is missing`);
    if (typeof m['junior'] !== 'string' || !seen.has(m['junior']))
      out.push(`${at}.junior: the id of one of its sliders`);
    if (!def.predictions.includes(m['predict'] as Prediction))
      out.push(`${at}.predict: one of ${def.predictions.join(', ')}`);
    const change = m['change'];
    if (change !== undefined) {
      const sl = isObj(change)
        ? (sliders as Slider[]).find((s) => isObj(s) && s.id === change['slider'])
        : undefined;
      if (!isObj(change) || !sl || typeof change['to'] !== 'number')
        out.push(`${at}.change: { slider, to } with one of its sliders`);
      else if (change['to'] < sl.min || change['to'] > sl.max || change['to'] === sl.value)
        out.push(`${at}.change.to: inside the slider and not its starting value`);
    }
    if (out.length === 0 && kind === 'four-bar') {
      const v = valuesOf(m as unknown as Machine);
      if (fourBarRange(v).assembles === false)
        out.push(`${at}: these lengths can't be joined up at any crank angle`);
    }
  });
  out.push(...challengeProblems(raw, machines as Machine[]));
  return out;
}

function challengeProblems(raw: Record<string, unknown>, machines: Machine[]): string[] {
  const out: string[] = [];
  const list = raw['challenges'];
  if (list === undefined) {
    if (raw['status'] === 'published') out.push('challenges: a published Try it has 3 to 5');
    return out;
  }
  if (!Array.isArray(list) || list.length > MAX_CHALLENGES)
    return [`challenges: a list of at most ${MAX_CHALLENGES}`];
  if (raw['status'] === 'published' && list.length < 3)
    out.push('challenges: a published Try it has 3 to 5');
  const ids = new Set<string>();
  list.forEach((c, i) => {
    const at = `challenges[${i}]`;
    if (!isObj(c)) return void out.push(`${at}: not an object`);
    const id = c['id'];
    if (typeof id !== 'string' || !/^[a-z]+(_[a-z]+)*$/.test(id) || id.length > 30)
      out.push(`${at}.id: lower-case words joined by _ (its words' keys use it)`);
    else if (ids.has(id)) out.push(`${at}.id: "${id}" is used twice`);
    else ids.add(id);
    const machine = machines.find((m) => isObj(m) && m.id === c['machine']);
    if (!machine) return void out.push(`${at}.machine: the id of one of the machines`);
    const def = KIND_DEFS[machine.kind];
    if (!def) return;
    if (!def.steady.includes(String(c['measure'])))
      out.push(`${at}.measure: one of ${def.steady.join(', ')}`);
    const targets = c['targets'];
    if (
      !Array.isArray(targets) ||
      targets.length < 1 ||
      targets.length > 8 ||
      !targets.every((t) => typeof t === 'number' && Number.isFinite(t) && t >= 0)
    )
      out.push(`${at}.targets: 1 to 8 numbers, none below 0`);
    const margin = c['margin'];
    if (margin !== undefined && (typeof margin !== 'number' || margin < 0 || margin > 0.25))
      out.push(`${at}.margin: 0 to 0.25 (a share of the target)`);
    if (c['percent'] !== undefined && typeof c['percent'] !== 'boolean')
      out.push(`${at}.percent: true or false`);
    const levels = c['levels'];
    if (
      !Array.isArray(levels) ||
      levels.length < 1 ||
      !levels.every((l) => LEVEL_IDS.includes(l as Level)) ||
      new Set(levels).size !== levels.length
    )
      out.push(`${at}.levels: some of ${LEVEL_IDS.join(', ')}`);
    const hints = c['hints'];
    if (typeof hints !== 'number' || !Number.isInteger(hints) || hints < 1 || hints > 3)
      out.push(`${at}.hints: 1 to 3`);
    const changes = c['changes'];
    if (typeof changes !== 'number' || !Number.isInteger(changes) || changes < 1 || changes > 20)
      out.push(`${at}.changes: 1 to 20`);
    const start = c['start'];
    if (
      start !== undefined &&
      (!isObj(start) ||
        !Object.entries(start).every(([k, v]) => {
          const sl = machine.sliders.find((x) => x.id === k);
          return !!sl && typeof v === 'number' && v >= sl.min && v <= sl.max;
        }))
    )
      out.push(`${at}.start: values for its machine's sliders, inside their ranges`);
  });
  return out;
}

/** The keys of a challenge's words in the site's translations. */
export function challengeKeys(c: Challenge): string[] {
  const base = `tryit_ch_${c.id}`;
  return [
    `${base}_name`,
    `${base}_goal`,
    ...HINT_WORDS.slice(0, c.hints).map((w) => `${base}_hint_${w}`)
  ];
}

/** Is the measure on target (within the challenge's margin)? */
export function onTarget(c: Challenge, target: number, measures: Record<string, number>): boolean {
  const v = measures[c.measure];
  if (v === undefined || !Number.isFinite(v)) return false;
  const tolerance = Math.max((c.margin ?? DEFAULT_MARGIN) * Math.abs(target), 1e-6);
  return Math.abs(v - target) <= tolerance;
}

/** The slider values a challenge starts from. */
export function challengeValues(c: Challenge, machine: Machine): Record<string, number> {
  return { ...valuesOf(machine), ...(c.start ?? {}) };
}

/** The measures of a machine with these values: the same at any moment for steady measures. */
export function steadyMeasures(machine: Machine, values: Record<string, number>) {
  const f = frameAt(machine.kind, values, 0);
  return f.lock ? null : f.measures;
}

/**
 * The target for this go (TI-10): drawn from the challenge's targets, leaving out any the
 * machine already meets as it starts, so there is always something to do.
 */
export function drawTarget(c: Challenge, machine: Machine, random: () => number = Math.random) {
  const start = steadyMeasures(machine, challengeValues(c, machine)) ?? {};
  const open = c.targets.filter((t) => !onTarget(c, t, start));
  const from = open.length ? open : c.targets;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))] ?? 0;
}

/**
 * Stars, not scores (TI-12): 1 for solving, 2 for solving within the challenge's slider
 * changes, 3 when the prediction before it was right as well.
 */
export function challengeStars(
  c: Challenge,
  done: { solved: boolean; changes: number; predictedRight: boolean }
): 0 | 1 | 2 | 3 {
  if (!done.solved) return 0;
  if (done.changes > c.changes) return 1;
  return done.predictedRight ? 3 : 2;
}

const onStep = (v: number, p: ParamDef) => Math.abs(v / p.step - Math.round(v / p.step)) < 1e-9;

/** The machine's starting slider values. */
export function valuesOf(machine: Machine): Record<string, number> {
  return Object.fromEntries(machine.sliders.map((s) => [s.id, s.value]));
}

// ---------------------------------------------------------------------------------------------
// Shapes: what the page draws. Millimetres at true scale, y down, angles in degrees clockwise.

export type Shape =
  | { type: 'gear'; id: string; x: number; y: number; r: number; teeth: number; angle: number }
  | { type: 'disc'; id: string; x: number; y: number; r: number; angle: number }
  | { type: 'bar'; id: string; x1: number; y1: number; x2: number; y2: number }
  | { type: 'block'; id: string; x: number; y: number; w: number; h: number }
  | { type: 'joint'; id: string; x: number; y: number; fixed: boolean }
  | {
      type: 'slotted';
      id: string;
      x: number;
      y: number;
      r: number;
      slots: number;
      angle: number;
    };

/** Why a machine can't move on (TI-3: "a clear message when a linkage locks"). */
export type Lock = 'too-long' | 'stuck' | 'rod-too-short' | 'pulleys-touch' | 'feet-too-close';

export interface Frame {
  shapes: Shape[];
  measures: Record<string, number>;
  /** Set when the machine can't move here; the page says why and stops. */
  lock: Lock | null;
}

/** Gear size: module 2 mm, so a gear's pitch radius is its teeth in millimetres. */
export const GEAR_MODULE = 2;
const pitchR = (teeth: number) => (teeth * GEAR_MODULE) / 2;
const TAU = 2 * Math.PI;
const deg = (rad: number) => (rad * 180) / Math.PI;
const round = (v: number, places = 2) => {
  const f = 10 ** places;
  return Math.round(v * f) / f || 0; // no −0
};

/** Where every part is after `seconds` of running at these slider values. */
export function frameAt(kind: Kind, v: Record<string, number>, seconds: number): Frame {
  const turns = ((v['rpm'] ?? 0) / 60) * seconds; // input turns so far
  const theta = turns * TAU;
  switch (kind) {
    case 'gear-train':
      return gearTrain(v, theta);
    case 'crank-slider':
      return crankSlider(v['crank'] ?? 0, v['rod'] ?? 0, theta, (v['rpm'] ?? 0) * (TAU / 60), 0);
    case 'four-bar':
      return fourBar(v, theta);
    case 'cam':
      return cam(v, theta);
    case 'pulley':
      return pulley(v, theta);
    case 'geneva':
      return geneva(v, theta);
    case 'geared-crank':
      return gearedCrank(v, theta);
    case 'rack':
      return rack(v, theta);
    case 'worm':
      return worm(v, theta);
    case 'planetary':
      return planetary(v, theta);
    case 'ratchet':
      return ratchet(v, theta);
    case 'lever':
      return lever(v, theta);
    case 'wheel-axle':
      return wheelAxle(v, theta);
    case 'scissor':
      return scissor(v, theta);
    case 'u-joint':
      return uJoint(v, theta);
    case 'flywheel':
      return flywheel(v, theta);
    case 'spring':
      return bouncer(v, theta, 0.05, false);
    case 'damper':
      return bouncer(v, theta, (v['damping'] ?? 5) / 100, true);
    case 'bearing':
      return spinDown(v, theta, v['bearing'] === 1 ? 0.005 : 0.6, v['bearing'] === 1);
    case 'bushing':
      return spinDown(v, theta, v['bushing'] === 1 ? 0.25 : 0.6, v['bushing'] === 1);
    case 'thrust-washer':
      return thrustWasher(v, theta);
    case 'collar':
      return collar(v, theta);
    case 'key':
      return keyed(v, theta);
    case 'thread':
      return thread(v, theta);
  }
}

/** The skewer axle's radius (a 3 mm skewer). */
const AXLE_R = 0.0015;

/**
 * A solid disc wheel spun to `rpm` and let go, slowed by friction at its axle: the friction torque
 * is μ × weight × axle radius and the disc's I is ½ m R², so it slows by 2μ g r ÷ R² radians a
 * second each second, whatever it weighs. Rubbing card μ ≈ 0.6, a straw bushing ≈ 0.25, a ball
 * bearing ≈ 0.005 (typical values; real ones vary). The page spins it again a second after it stops.
 */
function spinDown(v: Record<string, number>, theta: number, mu: number, part: boolean): Frame {
  const rpm = v['rpm'] ?? 0;
  const R = (v['diameter'] ?? 100) / 2000;
  const w0 = (rpm * TAU) / 60;
  const slow = (2 * mu * 9.81 * AXLE_R) / (R * R);
  const stop = w0 / slow;
  const seconds = rpm > 0 ? (theta / TAU) * (60 / rpm) : 0;
  const t = seconds % (stop + 1);
  const run = Math.min(t, stop);
  const angle = w0 * run - (slow * run * run) / 2;
  const now = t < stop ? ((w0 - slow * t) * 60) / TAU : 0;
  const rr = (v['diameter'] ?? 100) / 2;
  const [mx, my] = fromTop(rr - 6, deg(angle));
  const shapes: Shape[] = [
    { type: 'disc', id: 'wheel', x: 0, y: 0, r: rr, angle: deg(angle) },
    { type: 'joint', id: 'rim-mark', x: mx, y: my, fixed: false }
  ];
  if (part) shapes.push({ type: 'disc', id: 'sleeve', x: 0, y: 0, r: 7, angle: 0 });
  shapes.push({ type: 'joint', id: 'axle', x: 0, y: 0, fixed: true });
  return {
    shapes,
    lock: null,
    measures: {
      spinSeconds: round(stop, 1),
      coastTurns: round((w0 * w0) / (2 * slow) / TAU, 1),
      wheelRpm: round(now, 1)
    }
  };
}

/**
 * A turntable turning on its base: the rubbing faces (an even ring, 10 mm across the middle) need
 * a turning force of μ × weight × ⅔ × 10 mm, felt as a push at its 60 mm rim. Card on card
 * μ ≈ 0.5, a smooth washer ≈ 0.15 (typical values).
 */
function thrustWasher(v: Record<string, number>, theta: number): Frame {
  const washer = v['washer'] === 1;
  const mu = washer ? 0.15 : 0.5;
  const weight = v['weight'] ?? 500;
  const push = (mu * weight * (2 / 3) * 10) / 60;
  const shapes: Shape[] = [
    // Seen from above: the turntable, the load on it, and the washer at its middle.
    { type: 'disc', id: 'turntable', x: 0, y: 0, r: 60, angle: deg(theta) },
    { type: 'block', id: 'load', x: -15, y: -15, w: 30, h: 30 }
  ];
  if (washer) shapes.push({ type: 'disc', id: 'washer', x: 0, y: 0, r: 10, angle: 0 });
  shapes.push({ type: 'joint', id: 'axle', x: 0, y: 0, fixed: true });
  return { shapes, lock: null, measures: { push: round(push, 1) } };
}

/** How hard each fitting holds a part on its axle, in grams of push (typical card and glue). */
const SNUG_HOLD = 100;
const COLLAR_HOLD = 1000;

/**
 * A wheel on its axle pushed sideways by `side` grams as it turns: a snug card hole holds about
 * 100 g; a collar glued on beside it about 1000 g. When the push is more than the hold, the wheel
 * creeps along the axle (shown, not measured to scale).
 */
function collar(v: Record<string, number>, theta: number): Frame {
  const on = v['collar'] === 1;
  const hold = on ? COLLAR_HOLD : SNUG_HOLD;
  const side = v['side'] ?? 0;
  const holds = side <= hold;
  const drift = holds ? 0 : ((theta / TAU) * 6) % 60;
  const x = -20 + drift;
  const wobble = 20 * Math.cos(theta);
  const shapes: Shape[] = [
    { type: 'bar', id: 'axle-rod', x1: -50, y1: 0, x2: 60, y2: 0 },
    { type: 'block', id: 'wheel', x: x - 4, y: -30, w: 8, h: 60 },
    { type: 'joint', id: 'spoke-mark', x: x, y: wobble, fixed: false }
  ];
  if (on)
    shapes.push(
      { type: 'block', id: 'collar-left', x: x - 12, y: -6, w: 6, h: 12 },
      { type: 'block', id: 'collar-right', x: x + 6, y: -6, w: 6, h: 12 }
    );
  return {
    shapes,
    lock: null,
    measures: { holds: holds ? 1 : 0, spare: hold - side, drift: round(drift, 1) }
  };
}

/** A drum held on its axle by grip alone holds a load of about 150 g on its 20 mm radius. */
const GRIP_HOLD = 150;
const KEY_HOLD = 5000;

/**
 * A winch drum on a turning axle lifting a load: without a key, the drum turns with the axle only
 * while the grip can hold the load (about 150 g on a 20 mm drum); past that the axle turns inside
 * it and the load stays put. A key through both holds far more than the sliders go.
 */
function keyed(v: Record<string, number>, theta: number): Frame {
  const on = v['key'] === 1;
  const hold = on ? KEY_HOLD : GRIP_HOLD;
  const weight = v['weight'] ?? 100;
  const holds = weight <= hold;
  const drum = holds ? theta : 0;
  const lifted = 20 * drum;
  const run = 60;
  const top = 30 + run - (((lifted % run) + run) % run);
  const shapes: Shape[] = [
    { type: 'disc', id: 'drum', x: 0, y: 0, r: 20, angle: deg(drum) },
    { type: 'disc', id: 'axle-end', x: 0, y: 0, r: 5, angle: deg(theta) },
    { type: 'bar', id: 'rope', x1: -20, y1: 0, x2: -20, y2: top },
    { type: 'block', id: 'load', x: -30, y: top, w: 20, h: 14 }
  ];
  if (on) {
    const [kx, ky] = fromTop(12, deg(drum) + 90);
    shapes.push({ type: 'bar', id: 'key-bar', x1: 0, y1: 0, x2: kx, y2: ky });
  }
  return {
    shapes,
    lock: null,
    measures: { holds: holds ? 1 : 0, spare: hold - weight, lifted: round(lifted, 1) }
  };
}

/** A nut turned along a bolt: one turn moves it on one pitch, so 1 cm takes 10 ÷ pitch turns. */
function thread(v: Record<string, number>, theta: number): Frame {
  const pitch = v['pitch'] ?? 1;
  const travelled = (theta / TAU) * pitch;
  const run = 40;
  const x = -20 + (travelled % run);
  const marks: Shape[] = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
    const mx = -40 + k * 10;
    return { type: 'bar', id: `thread-${k}`, x1: mx - 2, y1: -6, x2: mx + 2, y2: 6 };
  });
  return {
    shapes: [
      { type: 'bar', id: 'bolt', x1: -45, y1: 0, x2: 45, y2: 0 },
      ...marks,
      { type: 'block', id: 'nut', x: x - 6, y: -12, w: 12, h: 24 },
      { type: 'disc', id: 'nut-end', x: 0, y: 50, r: 16, angle: deg(theta) }
    ],
    lock: null,
    measures: {
      turnsPerCm: round(10 / pitch),
      nutSpeed: round(((v['rpm'] ?? 0) * pitch) / 60, 2),
      travelled: round(travelled, 1)
    }
  };
}

/**
 * A flywheel (a solid disc, I = ½ m r²) turning at `rpm`: it stores ½ I ω². Once a turn the motor
 * gives it `kick` millijoules and friction takes as much back, so its speed rises and falls by
 * about kick ÷ (I ω²) of itself; with the motor off, it coasts for its energy ÷ kick turns.
 */
function flywheel(v: Record<string, number>, theta: number): Frame {
  const r = (v['diameter'] ?? 100) / 2000; // m
  const m = (v['mass'] ?? 200) / 1000; // kg
  const kick = (v['kick'] ?? 1) / 1000; // J
  const w = ((v['rpm'] ?? 0) * TAU) / 60;
  const inertia = 0.5 * m * r * r;
  const stored = 0.5 * inertia * w * w;
  const wobble = inertia * w * w > 0 ? Math.min(1, kick / (inertia * w * w)) : 1;
  // Faster just after each kick, slower just before the next.
  const angle = theta + (wobble / 2) * (1 - Math.cos(theta));
  const now = (v['rpm'] ?? 0) * (1 + (wobble / 2) * Math.sin(theta));
  const rr = (v['diameter'] ?? 100) / 2;
  const [mx, my] = fromTop(rr - 6, deg(angle));
  return {
    shapes: [
      { type: 'disc', id: 'flywheel', x: 0, y: 0, r: rr, angle: deg(angle) },
      { type: 'joint', id: 'rim-mark', x: mx, y: my, fixed: false },
      { type: 'joint', id: 'axle', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      energy: round(stored * 1000, 1),
      wobble: round(wobble * 100, 1),
      coastTurns: round(kick > 0 ? stored / kick : 0, 1),
      flywheelRpm: round(now, 1)
    }
  };
}

/**
 * A weight on a spring (Hooke's law: it stretches weight × g ÷ stiffness), its top moved up and
 * down `shake` mm by a crank. It bounces by itself at √(stiffness ÷ mass) radians a second; shaken
 * near that speed the bounce grows (resonance), as much as the damping lets it.
 */
function bouncer(v: Record<string, number>, theta: number, zeta: number, damper: boolean): Frame {
  const k = v['stiffness'] ?? 50; // N/m
  const m = (v['weight'] ?? 500) / 1000; // kg
  const shake = v['shake'] ?? 5;
  const wn = Math.sqrt(k / m);
  const natural = (wn * 60) / TAU;
  const ratio = (v['rpm'] ?? 0) / natural;
  const gain = 1 / Math.sqrt((1 - ratio * ratio) ** 2 + (2 * zeta * ratio) ** 2);
  const lagAngle = Math.atan2(2 * zeta * ratio, 1 - ratio * ratio);
  const peak = zeta < Math.SQRT1_2 ? 1 / (2 * zeta * Math.sqrt(1 - zeta * zeta)) : 1;
  const stretch = (m * 9.81 * 1000) / k; // mm
  const amplitude = shake * gain;
  // The top and the weight, drawn shorter than true scale beyond 60 mm of stretch.
  const top = -shake * Math.cos(theta);
  const bob = amplitude * Math.cos(theta - lagAngle);
  const rest = 30 + Math.min(stretch, 60);
  const y = rest - bob;
  const coils: Shape[] = [];
  const turns = 6;
  for (let i = 0; i < turns; i++) {
    const ya = top + 6 + ((y - top - 6) * i) / turns;
    const yb = top + 6 + ((y - top - 6) * (i + 1)) / turns;
    coils.push({
      type: 'bar',
      id: `coil-${i}`,
      x1: i % 2 === 0 ? -8 : 8,
      y1: ya,
      x2: i % 2 === 0 ? 8 : -8,
      y2: yb
    });
  }
  const parts: Shape[] = [
    { type: 'block', id: 'top', x: -30, y: top, w: 60, h: 6 },
    ...coils,
    { type: 'block', id: 'weight', x: -15, y, w: 30, h: 20 },
    { type: 'joint', id: 'weight-mark', x: 0, y: y + 10, fixed: false }
  ];
  if (damper) {
    const mid = (top + 6 + y) / 2;
    parts.push(
      { type: 'bar', id: 'damper-rod', x1: 22, y1: top + 6, x2: 22, y2: mid },
      { type: 'block', id: 'damper-body', x: 17, y: mid - 4, w: 10, h: y - mid + 4 }
    );
  }
  return {
    shapes: parts,
    lock: null,
    measures: damper
      ? {
          naturalBpm: round(natural, 1),
          amplitude: round(amplitude, 1),
          peakAmplitude: round(shake * peak, 1),
          bob: round(bob, 1)
        }
      : {
          stretch: round(stretch, 1),
          naturalBpm: round(natural, 1),
          amplitude: round(amplitude, 1),
          bob: round(bob, 1)
        }
  };
}

/** A point `r` from the centre at `a` degrees clockwise from straight up (y down). */
const fromTop = (r: number, a: number): [number, number] => [
  r * Math.sin((a * Math.PI) / 180),
  -r * Math.cos((a * Math.PI) / 180)
];

/**
 * A ratchet: the arm rocks through `swing` degrees once a turn of the crank. On the forward
 * stroke its pawl first slides over the teeth (the swing left over after whole teeth), then
 * catches and pushes the wheel on by whole teeth; on the way back the wheel is held still.
 */
function ratchet(v: Record<string, number>, theta: number): Frame {
  const teeth = v['teeth'] ?? 12;
  const swing = v['swing'] ?? 30;
  const r = pitchR(teeth);
  const toothAngle = 360 / teeth;
  const perSwing = Math.floor(swing / toothAngle + 1e-9);
  const step = perSwing * toothAngle;
  const k = Math.floor(theta / TAU);
  const phase = theta - k * TAU;
  const arm = (swing / 2) * (1 - Math.cos(phase)); // degrees on from where the arm starts
  const forward = phase < Math.PI;
  const wheel = k * step + (forward ? Math.max(0, arm - (swing - step)) : step);
  const a = -40 + arm;
  // The pawls lie almost along the rim, their tips on the teeth.
  const [ex, ey] = fromTop(r + 22, a);
  const [px, py] = fromTop(r + 2, a + 35);
  const [cx, cy] = fromTop(r + 22, 75);
  const [hx, hy] = fromTop(r + 2, 40);
  return {
    shapes: [
      { type: 'gear', id: 'wheel', x: 0, y: 0, r, teeth, angle: wheel },
      { type: 'bar', id: 'arm', x1: 0, y1: 0, x2: ex, y2: ey },
      { type: 'bar', id: 'pawl', x1: ex, y1: ey, x2: px, y2: py },
      { type: 'bar', id: 'holding-pawl', x1: cx, y1: cy, x2: hx, y2: hy },
      { type: 'joint', id: 'arm-end', x: ex, y: ey, fixed: false },
      { type: 'joint', id: 'holding-axle', x: cx, y: cy, fixed: true },
      { type: 'joint', id: 'axle', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      toothAngle: round(toothAngle),
      teethPerSwing: perSwing,
      stepAngle: round(step),
      outputRpm: round(((v['rpm'] ?? 0) * step) / 360),
      wheelAngle: round(wheel, 1)
    }
  };
}

/**
 * A first-class lever: the beam tips up to 15° each way as the crank turns. Moments balance about
 * the pivot, so the push needed is the load's weight × load arm ÷ effort arm (the beam's own
 * weight and friction left out); the load moves load arm ÷ effort arm as far as the push.
 */
function lever(v: Record<string, number>, theta: number): Frame {
  const effort = v['effort'] ?? 50;
  const load = v['load'] ?? 50;
  const weight = v['weight'] ?? 100;
  const tilt = ((15 * Math.PI) / 180) * Math.sin(theta);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const lx = load * c;
  const ly = -load * s;
  const h = 8 + weight / 100;
  return {
    shapes: [
      { type: 'block', id: 'stand', x: -8, y: 4, w: 16, h: 16 },
      { type: 'bar', id: 'beam', x1: -effort * c, y1: effort * s, x2: lx, y2: ly },
      { type: 'block', id: 'load', x: lx - 10, y: ly - h, w: 20, h },
      { type: 'joint', id: 'effort-end', x: -effort * c, y: effort * s, fixed: false },
      { type: 'joint', id: 'pivot', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      advantage: round(effort / load),
      push: round((weight * load) / effort, 1),
      loadMoves: round(load / effort),
      loadHeight: round(-ly, 1)
    }
  };
}

/**
 * A wheel and axle (a winch): one turn winds one axle's distance round of rope. The push on the
 * wheel's rim needed is the load's weight × axle ÷ wheel (friction left out).
 */
function wheelAxle(v: Record<string, number>, theta: number): Frame {
  const wheel = v['wheel'] ?? 100;
  const axle = v['axle'] ?? 20;
  const weight = v['weight'] ?? 100;
  const a = axle / 2;
  const lifted = a * theta; // turning clockwise winds the rope on the left side up
  // The load shown comes back down to the bottom when it reaches the top of its run.
  const run = 60;
  const top = wheel / 2 + 10 + run - (((lifted % run) + run) % run);
  const [hx, hy] = fromTop(wheel / 2, deg(theta) + 90);
  return {
    shapes: [
      { type: 'disc', id: 'wheel', x: 0, y: 0, r: wheel / 2, angle: deg(theta) },
      { type: 'disc', id: 'axle', x: 0, y: 0, r: a, angle: deg(theta) },
      { type: 'bar', id: 'rope', x1: -a, y1: 0, x2: -a, y2: top },
      { type: 'block', id: 'load', x: -a - 10, y: top, w: 20, h: 14 },
      { type: 'joint', id: 'handle', x: hx, y: hy, fixed: false },
      { type: 'joint', id: 'axle-centre', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      advantage: round(wheel / axle),
      push: round((weight * axle) / wheel, 1),
      ropeSpeed: round((Math.PI * axle * (v['rpm'] ?? 0)) / 60, 1),
      lifted: round(lifted, 1)
    }
  };
}

/**
 * A scissor lift: each stage is two arms crossed at their middles. The crank slides one foot
 * between 0.95 × arm from the fixed foot and 2 × crank closer; each stage stands
 * √(arm² − width²) high.
 */
function scissor(v: Record<string, number>, theta: number): Frame {
  const stages = v['stages'] ?? 2;
  const arm = v['arms'] ?? 80;
  const crank = v['crank'] ?? 10;
  const wide = 0.95 * arm;
  const narrow = wide - 2 * crank;
  const high = (w: number) => stages * Math.sqrt(arm * arm - w * w);
  if (narrow < 0.15 * arm)
    return {
      shapes: [{ type: 'joint', id: 'foot', x: 0, y: 0, fixed: true }],
      measures: {},
      lock: 'feet-too-close'
    };
  const w = wide - crank * (1 - Math.cos(theta));
  const each = Math.sqrt(arm * arm - w * w);
  const height = stages * each;
  const arms: Shape[] = [];
  for (let k = 0; k < stages; k++) {
    const y0 = -k * each;
    const y1 = -(k + 1) * each;
    arms.push(
      { type: 'bar', id: `arm-a-${k}`, x1: 0, y1: y0, x2: w, y2: y1 },
      { type: 'bar', id: `arm-b-${k}`, x1: w, y1: y0, x2: 0, y2: y1 },
      { type: 'joint', id: `cross-${k}`, x: w / 2, y: (y0 + y1) / 2, fixed: false }
    );
  }
  const rise = high(narrow) - high(wide);
  return {
    shapes: [
      { type: 'bar', id: 'ground', x1: -10, y1: 0, x2: wide + 10, y2: 0 },
      ...arms,
      { type: 'block', id: 'platform', x: -10, y: -height - 6, w: wide + 20, h: 6 },
      { type: 'joint', id: 'foot', x: 0, y: 0, fixed: true },
      { type: 'joint', id: 'sliding-foot', x: w, y: 0, fixed: false },
      { type: 'joint', id: 'top', x: w / 2, y: -height, fixed: false }
    ],
    lock: null,
    measures: {
      height: round(height, 1),
      maxHeight: round(high(narrow), 1),
      liftRange: round(rise, 1),
      liftPerMm: round(rise / (2 * crank))
    }
  };
}

/**
 * A universal joint with its shafts `angle` degrees apart: the output turns as often as the input
 * (the same speed on average), but speeds up and slows down twice a turn, between
 * input × cos(angle) and input ÷ cos(angle).
 */
function uJoint(v: Record<string, number>, theta: number): Frame {
  const rpm = v['rpm'] ?? 0;
  const beta = ((v['angle'] ?? 0) * Math.PI) / 180;
  const cb = Math.cos(beta);
  let lag = Math.atan2(Math.sin(theta), Math.cos(theta) * cb) - theta;
  lag -= TAU * Math.round(lag / TAU);
  const out = theta + lag;
  const now = (rpm * cb) / (1 - Math.sin(beta) ** 2 * Math.cos(theta) ** 2);
  const yoke = 8 * Math.cos(theta);
  return {
    shapes: [
      { type: 'bar', id: 'input-shaft', x1: -70, y1: 0, x2: -6, y2: 0 },
      {
        type: 'bar',
        id: 'output-shaft',
        x1: 6 * cb,
        y1: 6 * Math.sin(beta),
        x2: 70 * cb,
        y2: 70 * Math.sin(beta)
      },
      { type: 'bar', id: 'cross', x1: 0, y1: -yoke, x2: 0, y2: yoke },
      { type: 'joint', id: 'centre', x: 0, y: 0, fixed: true },
      { type: 'disc', id: 'input-end', x: -35, y: 70, r: 18, angle: deg(theta) },
      { type: 'disc', id: 'output-end', x: 35, y: 70, r: 18, angle: deg(out) }
    ],
    lock: null,
    measures: {
      outputRpm: round(rpm),
      minRpm: round(rpm * cb),
      maxRpm: round(rpm / cb),
      speedNow: round(now),
      lag: round(deg(-lag), 1)
    }
  };
}

/** A pinion turning a rack: one turn moves the rack one pitch circle round (2πr). */
function rack(v: Record<string, number>, theta: number): Frame {
  const r = pitchR(v['teeth'] ?? 0);
  const travel = TAU * r;
  // Turning clockwise (y down), the pinion's lowest point, and the rack, move left.
  const moved = -r * theta;
  // The rack shown grows with the pinion; a mark on it shows it moving, coming round at the end.
  const shown = Math.max(80, 5 * r);
  const half = shown / 2;
  const mark = ((((moved + half) % shown) + shown) % shown) - half;
  return {
    shapes: [
      { type: 'block', id: 'rack', x: -half, y: r, w: shown, h: 12 },
      { type: 'joint', id: 'rack-mark', x: mark, y: r + 6, fixed: false },
      { type: 'gear', id: 'pinion', x: 0, y: 0, r, teeth: v['teeth'] ?? 0, angle: deg(theta) },
      { type: 'joint', id: 'axle', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      travelPerTurn: round(travel, 1),
      rackSpeed: round((travel * (v['rpm'] ?? 0)) / 60, 1),
      travelled: round(-moved, 1)
    }
  };
}

/** A worm and worm wheel: each turn of the worm moves the wheel on by `starts` teeth. */
function worm(v: Record<string, number>, theta: number): Frame {
  const teeth = v['teeth'] ?? 0;
  const starts = v['starts'] ?? 1;
  const r = pitchR(teeth);
  const lead = starts * Math.PI * GEAR_MODULE; // how far the thread moves along in one turn
  const y = -r - 8; // the worm's axle, above the wheel
  const shift = ((((theta / TAU) * lead) % 12) + 12) % 12;
  const threads: Shape[] = [0, 1, 2, 3, 4].map((k) => {
    const x = -30 + k * 12 + shift;
    return { type: 'bar', id: `thread-${k}`, x1: x - 3, y1: y - 7, x2: x + 3, y2: y + 7 };
  });
  return {
    shapes: [
      { type: 'gear', id: 'wheel', x: 0, y: 0, r, teeth, angle: deg((theta * starts) / teeth) },
      { type: 'block', id: 'worm', x: -36, y: y - 7, w: 72, h: 14 },
      ...threads,
      { type: 'joint', id: 'axle', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      ratio: round(teeth / starts, 3),
      outputRpm: round(((v['rpm'] ?? 0) * starts) / teeth),
      torqueGain: round(teeth / starts, 2),
      inputTurns: round(theta / TAU, 2)
    }
  };
}

/**
 * A planetary gear set with the ring held still: the sun turns, the planets roll round inside the
 * ring and carry their carrier round the same way, slower (sun ÷ (sun + ring) of the sun's speed).
 */
function planetary(v: Record<string, number>, theta: number): Frame {
  const sun = v['sun'] ?? 0;
  const planet = v['planet'] ?? 0;
  const ring = sun + 2 * planet; // the teeth a ring needs for the planets to fit
  const carrier = (theta * sun) / (sun + ring);
  const spin = carrier * (1 - ring / planet); // each planet's own turning, seen from outside
  const d = pitchR(sun) + pitchR(planet);
  const planets: Shape[] = [];
  for (let k = 0; k < 3; k++) {
    const a = carrier + (k * TAU) / 3;
    const x = d * Math.cos(a);
    const y = d * Math.sin(a);
    planets.push(
      { type: 'bar', id: `carrier-${k}`, x1: 0, y1: 0, x2: x, y2: y },
      { type: 'gear', id: `planet-${k}`, x, y, r: pitchR(planet), teeth: planet, angle: deg(spin) },
      { type: 'joint', id: `planet-axle-${k}`, x, y, fixed: false }
    );
  }
  const ratio = (sun + ring) / sun;
  return {
    shapes: [
      { type: 'disc', id: 'ring', x: 0, y: 0, r: pitchR(ring) + 4, angle: 0 },
      { type: 'gear', id: 'sun', x: 0, y: 0, r: pitchR(sun), teeth: sun, angle: deg(theta) },
      ...planets,
      { type: 'joint', id: 'axle', x: 0, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      ring,
      ratio: round(ratio, 3),
      outputRpm: round((v['rpm'] ?? 0) / ratio),
      sameWay: 1,
      torqueGain: round(ratio, 2)
    }
  };
}

function gearTrain(v: Record<string, number>, theta: number): Frame {
  const teeth = [v['t1'], v['t2'], v['t3'], v['t4']].filter((t): t is number => !!t && t > 0);
  const shapes: Shape[] = [];
  let x = pitchR(teeth[0] ?? 0);
  teeth.forEach((t, i) => {
    if (i > 0) x += pitchR(teeth[i - 1] ?? 0) + pitchR(t);
    // Meshing gears turn opposite ways; their edges move together, so angle × teeth is shared.
    const angle = theta * ((teeth[0] ?? 0) / t) * (i % 2 === 0 ? 1 : -1);
    shapes.push({
      type: 'gear',
      id: `g${i + 1}`,
      x,
      y: 0,
      r: pitchR(t),
      teeth: t,
      angle: deg(angle)
    });
  });
  const first = teeth[0] ?? 1;
  const last = teeth[teeth.length - 1] ?? 1;
  return {
    shapes,
    lock: null,
    measures: {
      gears: teeth.length,
      // How many input turns for one output turn (above 1: slower and stronger).
      ratio: round(last / first, 3),
      outputRpm: round(((v['rpm'] ?? 0) * first) / last),
      sameWay: teeth.length % 2 === 1 ? 1 : 0,
      torqueGain: round(last / first, 3),
      inputTurns: round(theta / TAU, 3)
    }
  };
}

/**
 * A crank of radius r turning at w rad/s pushes a rod of length l; the slider moves along the
 * line through the crank's centre (x0 is where that centre is drawn). Position is measured from
 * the crank's centre to the slider's joint.
 */
function crankSlider(r: number, l: number, theta: number, w: number, x0: number): Frame {
  if (l <= r)
    return {
      shapes: [{ type: 'joint', id: 'crank-centre', x: x0, y: 0, fixed: true }],
      measures: { stroke: round(2 * r) },
      lock: 'rod-too-short'
    };
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const root = Math.sqrt(l * l - r * r * s * s);
  const x = r * c + root;
  const dx = -r * w * s - (r * r * w * s * c) / root; // mm/s
  const px = x0 + r * c;
  const py = r * s;
  return {
    shapes: [
      { type: 'bar', id: 'crank', x1: x0, y1: 0, x2: px, y2: py },
      { type: 'bar', id: 'rod', x1: px, y1: py, x2: x0 + x, y2: 0 },
      { type: 'block', id: 'slider', x: x0 + x - 15, y: -10, w: 30, h: 20 },
      { type: 'joint', id: 'crank-centre', x: x0, y: 0, fixed: true },
      { type: 'joint', id: 'crank-joint', x: px, y: py, fixed: false },
      { type: 'joint', id: 'slider-joint', x: x0 + x, y: 0, fixed: false }
    ],
    lock: null,
    measures: {
      position: round(x),
      speed: round(dx),
      stroke: round(2 * r),
      angle: round(((deg(theta) % 360) + 360) % 360, 1)
    }
  };
}

/**
 * A four-bar linkage: fixed pins A (0, 0) and D (ground, 0); the crank AB turns, the coupler BC
 * joins it to the rocker DC. C is where the coupler's and rocker's circles meet, on the side
 * the linkage starts on. Grashof's rule says whether the crank can turn all the way round.
 */
export function fourBarRange(v: Record<string, number>): {
  assembles: boolean;
  turnsFully: boolean;
  /** Crank angles (degrees) it can reach, when it can't turn fully. */
  from: number;
  to: number;
} {
  const g = v['ground'] ?? 0;
  const a = v['crank'] ?? 0;
  const b = v['coupler'] ?? 0;
  const c = v['rocker'] ?? 0;
  const links = [g, a, b, c].sort((x, y) => x - y);
  const [s = 0, p = 0, q = 0, l = 0] = links;
  // One link as long as the other three together: it can never be joined up.
  if (l >= s + p + q) return { assembles: false, turnsFully: false, from: 0, to: 0 };
  // The crank angles (every degree) where C exists.
  const ok = (t: number) => coupler(g, a, b, c, (t * Math.PI) / 180) !== null;
  const angles = Array.from({ length: 360 }, (_, t) => ok(t));
  if (angles.every(Boolean)) return { assembles: true, turnsFully: true, from: 0, to: 360 };
  const first = angles.indexOf(true);
  if (first < 0) return { assembles: false, turnsFully: false, from: 0, to: 0 };
  // The arc it can reach that holds the first good angle, going round past 0 if it must.
  let to = first;
  while (to < first + 359 && ok(to + 1)) to++;
  let from = first;
  while (from > first - 359 && ok(from - 1)) from--;
  return { assembles: true, turnsFully: false, from, to };
}

function coupler(
  g: number,
  a: number,
  b: number,
  c: number,
  theta: number
): { bx: number; by: number; cx: number; cy: number } | null {
  const bx = a * Math.cos(theta);
  const by = a * Math.sin(theta);
  // Circles: centre B radius b, centre D (g, 0) radius c.
  const dx = g - bx;
  const dy = -by;
  const d = Math.hypot(dx, dy);
  if (d > b + c + 1e-9 || d < Math.abs(b - c) - 1e-9 || d === 0) return null;
  const along = (b * b - c * c + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, b * b - along * along));
  const mx = bx + (along * dx) / d;
  const my = by + (along * dy) / d;
  // The upper branch (y negative is up on screen), the same all the way round.
  return { bx, by, cx: mx + (h * dy) / d, cy: my - (h * dx) / d };
}

function fourBar(v: Record<string, number>, theta: number): Frame {
  const g = v['ground'] ?? 0;
  const a = v['crank'] ?? 0;
  const b = v['coupler'] ?? 0;
  const c = v['rocker'] ?? 0;
  const range = fourBarRange(v);
  const fixed: Shape[] = [
    { type: 'bar', id: 'ground', x1: 0, y1: 0, x2: g, y2: 0 },
    { type: 'joint', id: 'a', x: 0, y: 0, fixed: true },
    { type: 'joint', id: 'd', x: g, y: 0, fixed: true }
  ];
  if (!range.assembles) return { shapes: fixed, measures: { turnsFully: 0 }, lock: 'too-long' };
  // A crank that can't turn fully rocks back and forth between its limits instead.
  let t = deg(theta);
  if (!range.turnsFully) {
    const span = range.to - range.from;
    const phase = ((t % (2 * span)) + 2 * span) % (2 * span);
    t = range.from + (phase <= span ? phase : 2 * span - phase);
  }
  const at = coupler(g, a, b, c, (t * Math.PI) / 180);
  if (!at) return { shapes: fixed, measures: { turnsFully: 0 }, lock: 'stuck' };
  const rocker = deg(Math.atan2(at.cy, at.cx - g));
  const swing = fourBarSwing(g, a, b, c, range);
  return {
    shapes: [
      ...fixed,
      { type: 'bar', id: 'crank', x1: 0, y1: 0, x2: at.bx, y2: at.by },
      { type: 'bar', id: 'coupler', x1: at.bx, y1: at.by, x2: at.cx, y2: at.cy },
      { type: 'bar', id: 'rocker', x1: g, y1: 0, x2: at.cx, y2: at.cy },
      { type: 'joint', id: 'b', x: at.bx, y: at.by, fixed: false },
      { type: 'joint', id: 'c', x: at.cx, y: at.cy, fixed: false }
    ],
    lock: null,
    measures: {
      angle: round(((t % 360) + 360) % 360, 1),
      rockerAngle: round(rocker, 1),
      swing: round(swing, 1),
      turnsFully: range.turnsFully ? 1 : 0
    }
  };
}

/** How far the rocker swings (degrees) over every crank angle it reaches. */
function fourBarSwing(
  g: number,
  a: number,
  b: number,
  c: number,
  range: { from: number; to: number }
): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let t = range.from; t <= range.to; t++) {
    const at = coupler(g, a, b, c, (t * Math.PI) / 180);
    if (!at) continue;
    // Angles measured from the ground line, kept on one side so they don't jump at ±180°.
    const r = deg(Math.atan2(-at.cy, at.cx - g));
    const r2 = r < -90 ? r + 360 : r;
    lo = Math.min(lo, r2);
    hi = Math.max(hi, r2);
  }
  return hi >= lo ? hi - lo : 0;
}

/** An eccentric cam: a disc of this radius turning about a point this far from its centre. */
function cam(v: Record<string, number>, theta: number): Frame {
  const R = v['radius'] ?? 0;
  const e = v['offset'] ?? 0;
  // Centre of the disc relative to the shaft; the flat follower rests on its top (y up = −).
  const cx = e * Math.sin(theta);
  const cy = -e * Math.cos(theta);
  const top = cy - R; // highest point of the disc
  const lift = -top - (R - e); // 0 at the lowest, 2e at the highest
  return {
    shapes: [
      { type: 'disc', id: 'cam', x: cx, y: cy, r: R, angle: deg(theta) },
      { type: 'joint', id: 'shaft', x: 0, y: 0, fixed: true },
      { type: 'block', id: 'follower', x: -R, y: top - 12, w: 2 * R, h: 12 },
      { type: 'bar', id: 'push-rod', x1: 0, y1: top - 12, x2: 0, y2: top - 12 - 40 }
    ],
    lock: null,
    measures: {
      lift: round(lift),
      rise: round(2 * e),
      angle: round(((deg(theta) % 360) + 360) % 360, 1)
    }
  };
}

/** Two pulleys and a belt (open, or crossed so the second turns the other way). */
function pulley(v: Record<string, number>, theta: number): Frame {
  const d1 = v['d1'] ?? 0;
  const d2 = v['d2'] ?? 0;
  const C = v['centres'] ?? 0;
  const crossed = (v['crossed'] ?? 0) === 1;
  const r1 = d1 / 2;
  const r2 = d2 / 2;
  if (C <= r1 + r2)
    return {
      shapes: [
        { type: 'disc', id: 'pulley-in', x: 0, y: 0, r: r1, angle: 0 },
        { type: 'disc', id: 'pulley-out', x: C, y: 0, r: r2, angle: 0 }
      ],
      measures: { ratio: round(d2 / d1, 3) },
      lock: 'pulleys-touch'
    };
  const out = theta * (d1 / d2) * (crossed ? -1 : 1);
  // Belt lines: tangents between the two circles (outer for open, inner for crossed).
  const k = crossed ? -1 : 1;
  const phi = Math.asin(Math.max(-1, Math.min(1, (r1 - k * r2) / C)));
  const tangent = (side: 1 | -1): Shape => ({
    type: 'bar',
    id: side === 1 ? 'belt-top' : 'belt-bottom',
    x1: r1 * Math.sin(phi),
    y1: -side * r1 * Math.cos(phi),
    x2: C + k * r2 * Math.sin(phi),
    y2: -side * k * r2 * Math.cos(phi)
  });
  const length = crossed
    ? 2 * C * Math.cos(phi) + (r1 + r2) * (Math.PI + 2 * phi)
    : 2 * C * Math.cos(phi) + Math.PI * (r1 + r2) + 2 * phi * (r1 - r2);
  return {
    shapes: [
      { type: 'disc', id: 'pulley-in', x: 0, y: 0, r: r1, angle: deg(theta) },
      { type: 'disc', id: 'pulley-out', x: C, y: 0, r: r2, angle: deg(out) },
      tangent(1),
      tangent(-1)
    ],
    lock: null,
    measures: {
      ratio: round(d2 / d1, 3),
      outputRpm: round(((v['rpm'] ?? 0) * d1) / d2),
      sameWay: crossed ? 0 : 1,
      beltSpeed: round((Math.PI * d1 * (v['rpm'] ?? 0)) / 60),
      beltLength: round(length, 1)
    }
  };
}

/**
 * A Geneva drive: the driver's peg enters one of n slots and turns the wheel one step (360/n
 * degrees), then the wheel rests while the driver goes round. The centres are a/sin(π/n) apart
 * so the peg meets each slot square on. At the start (time 0) the wheel is resting, with its
 * driver's peg pointing away from it.
 */
export function genevaIndex(n: number, armRadius: number, theta: number): number {
  return genevaRaw(n, armRadius, theta + Math.PI) - Math.PI / n;
}

/** The wheel's turn with the peg square in a slot at driver angle 0; genevaIndex starts at rest. */
function genevaRaw(n: number, a: number, theta: number): number {
  const C = a / Math.sin(Math.PI / n);
  const beta = Math.PI / 2 - Math.PI / n; // half the turn the peg is in a slot
  const k = Math.floor((theta + Math.PI) / TAU); // whole driver turns so far
  const phi = theta - k * TAU; // −π … π within this turn
  let local: number;
  if (phi < -beta) local = -Math.PI / n;
  else if (phi > beta) local = Math.PI / n;
  else local = Math.atan2(a * Math.sin(phi), C - a * Math.cos(phi));
  return k * (TAU / n) + local;
}

function geneva(v: Record<string, number>, theta: number): Frame {
  const n = v['slots'] ?? 4;
  const a = v['arm'] ?? 0;
  const C = a / Math.sin(Math.PI / n);
  const wheelR = Math.sqrt(C * C - a * a);
  const psi = genevaIndex(n, a, theta);
  const step = TAU / n;
  const beta = Math.PI / 2 - Math.PI / n;
  const pegAt = theta + Math.PI; // the peg starts pointing away from the wheel
  const phi = pegAt - Math.floor((pegAt + Math.PI) / TAU) * TAU;
  const px = a * Math.cos(pegAt);
  const py = a * Math.sin(pegAt);
  // The wheel turns the other way to the driver.
  return {
    shapes: [
      {
        type: 'disc',
        id: 'driver',
        x: 0,
        y: 0,
        r: Math.min(a * 0.35, (C - wheelR) * 0.9),
        angle: deg(pegAt)
      },
      { type: 'bar', id: 'arm', x1: 0, y1: 0, x2: px, y2: py },
      { type: 'joint', id: 'drive-peg', x: px, y: py, fixed: false },
      { type: 'slotted', id: 'wheel', x: C, y: 0, r: wheelR, slots: n, angle: deg(-psi) },
      { type: 'joint', id: 'driver-centre', x: 0, y: 0, fixed: true },
      { type: 'joint', id: 'wheel-centre', x: C, y: 0, fixed: true }
    ],
    lock: null,
    measures: {
      index: Math.floor(psi / step + 1e-6),
      stepAngle: round(360 / n, 1),
      moving: Math.abs(phi) <= beta ? 1 : 0,
      // The share of each driver turn the wheel rests (it moves for the rest).
      dwell: round(0.5 + 1 / n, 3),
      steps: round(psi / step, 3)
    }
  };
}

/** A motor's gear (t1) turns a gear (t2) on the crank's shaft; the crank drives a slider. */
function gearedCrank(v: Record<string, number>, theta: number): Frame {
  const t1 = v['t1'] ?? 1;
  const t2 = v['t2'] ?? 1;
  const crankTheta = theta * (t1 / t2);
  const crankRpm = ((v['rpm'] ?? 0) * t1) / t2;
  const x0 = pitchR(t1) + pitchR(t2);
  const gears: Shape[] = [
    { type: 'gear', id: 'g1', x: 0, y: 0, r: pitchR(t1), teeth: t1, angle: deg(theta) },
    { type: 'gear', id: 'g2', x: x0, y: 0, r: pitchR(t2), teeth: t2, angle: deg(-crankTheta) }
  ];
  // The crank is on the second gear's shaft, turning with it (the other way to the motor).
  const slide = crankSlider(
    v['crank'] ?? 0,
    v['rod'] ?? 0,
    -crankTheta,
    -crankRpm * (TAU / 60),
    x0
  );
  return {
    shapes: [...gears, ...slide.shapes],
    lock: slide.lock,
    measures: {
      crankRpm: round(crankRpm),
      strokesPerMinute: round(crankRpm),
      ...slide.measures
    }
  };
}

/**
 * The right answer to the machine's prediction (TI-5), worked out from its starting values (and
 * its `change`, when the question is about a change).
 */
export function predictionAnswer(machine: Machine): string {
  const v = valuesOf(machine);
  const after = machine.change ? { ...v, [machine.change.slider]: machine.change.to } : v;
  const m0 = frameAt(machine.kind, v, 0).measures;
  const m1 = frameAt(machine.kind, after, 0).measures;
  switch (machine.predict) {
    case 'direction':
      return m1['sameWay'] === 1 ? 'same' : 'opposite';
    case 'turns-fully':
      return m1['turnsFully'] === 1 ? 'yes' : 'no';
    case 'holds':
      return m1['holds'] === 1 ? 'yes' : 'no';
    case 'turns':
      return (m1['turnsPerCm'] ?? 0) > (machine.change ? (m0['turnsPerCm'] ?? 0) : 10)
        ? 'more'
        : 'fewer';
    case 'coast':
      return (m1['coastTurns'] ?? 0) > (machine.change ? (m0['coastTurns'] ?? 0) : 1)
        ? 'longer'
        : 'shorter';
    case 'effort': {
      // With a change: more or less push than before; without: than the load's weight.
      const before = machine.change ? (m0['push'] ?? 0) : (v['weight'] ?? 0);
      return (m1['push'] ?? 0) > before ? 'more' : 'less';
    }
    case 'stroke': {
      const a = m0['stroke'] ?? m0['rise'] ?? m0['liftRange'] ?? m0['amplitude'] ?? 0;
      const b = m1['stroke'] ?? m1['rise'] ?? m1['liftRange'] ?? m1['amplitude'] ?? 0;
      return b > a ? 'longer' : 'shorter';
    }
    case 'speed': {
      // Without a change: is the output faster or slower than the input?
      const key = ['outputRpm', 'crankRpm', 'rackSpeed'].find((k) => k in m0);
      if (machine.kind === 'geneva') {
        // A Geneva wheel always turns slower than its driver: one step per turn.
        return 'slower';
      }
      if (!key) return 'same';
      const input = machine.change ? (m0[key] ?? 0) : (v['rpm'] ?? 0);
      const output = m1[key] ?? 0;
      return output > input ? 'faster' : output < input ? 'slower' : 'same';
    }
  }
}

/** A Try it round entry, checked on the competition service (TI-14, TI-c2d). */
export interface RoundResult {
  status: 'done' | 'failed';
  /** 100 at the exact target, down to 1 at the edge of the margin; 0 when not on target. */
  score: number;
  /** The measure the machine gives with these values (null when it locks). */
  value: number | null;
}

/**
 * Checks an entry to a Try it round: the challenge's machine with the entrant's slider values,
 * every one of its sliders present and inside its range, nothing else. Null when the values
 * can't be read. The score rewards being closer to the exact target.
 */
export function checkRoundEntry(
  file: TryItFile,
  challengeId: string,
  target: number,
  raw: unknown
): RoundResult | null {
  const c = (file.challenges ?? []).find((x) => x.id === challengeId);
  const machine = c && file.machines.find((m) => m.id === c.machine);
  if (!c || !machine || typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const given = raw as Record<string, unknown>;
  if (Object.keys(given).length !== machine.sliders.length) return null;
  const values: Record<string, number> = {};
  for (const s of machine.sliders) {
    const v = given[s.id];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < s.min || v > s.max) return null;
    values[s.id] = v;
  }
  const m = steadyMeasures(machine, values);
  const value = m?.[c.measure];
  if (value === undefined || !Number.isFinite(value))
    return { status: 'failed', score: 0, value: null };
  if (!onTarget(c, target, { [c.measure]: value })) return { status: 'failed', score: 0, value };
  const tolerance = Math.max((c.margin ?? DEFAULT_MARGIN) * Math.abs(target), 1e-6);
  const score = Math.max(1, Math.round(100 * (1 - Math.abs(value - target) / tolerance)));
  return { status: 'done', score: Math.abs(value - target) < 1e-9 ? 100 : score, value };
}
