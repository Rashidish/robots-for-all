// AI Lab models (docs/specs/ai-lab.md AI-4, AI-6, AI-15): the one small model every trainer
// makes. Each sample is a short list of numbers (a trainer turns a movement, a drawing or a
// sensor reading into them); the model keeps, for every class, the average of its samples, and
// guesses the class whose average is closest. Small enough to run on a micro:bit V2 as data in
// a program, and simple enough to explain: "it picks the examples yours looks most like".
// Pure TypeScript, no dependencies; made and kept on the device only (AI-6).
import { ICON_NAMES } from '../../../../packages/blocks/src/icons';
import { AI_TRAINERS, type AiTrainer } from './trainers';

export const MODEL_FORMAT = 'robot-for-all-ai-model';
export const MODEL_VERSION = 1;
/** Two to six classes (AI Lab §4). */
export const MIN_CLASSES = 2;
export const MAX_CLASSES = 6;
/** At least five samples per class before training (AI Lab §4). */
export const MIN_SAMPLES = 5;
/** A class name: short, plain words (checked by the safety check before a program is shared). */
export const MAX_NAME = 24;
/** Numbers per sample: enough for any trainer, small enough for a micro:bit. */
export const MAX_FEATURES = 64;
/** The default *sure enough at* setting (AI-4), in per cent. */
export const DEFAULT_SURE = 70;

export interface AiClass {
  /** Short id used in programs, e.g. "c1". */
  id: string;
  /** The name the learner gave it, e.g. "wave". */
  name: string;
  /** A micro:bit picture (e.g. HAPPY), shown for the class on screen and on the LEDs. */
  picture: string;
}

export interface Sample {
  classId: string;
  features: number[];
}

export interface AiModel {
  format: typeof MODEL_FORMAT;
  version: typeof MODEL_VERSION;
  trainer: AiTrainer;
  classes: AiClass[];
  /** Per feature: the average over every sample, and how much it wobbles inside a class. */
  mean: number[];
  scale: number[];
  /** Per class (same order as classes): the average of its samples, after scaling. */
  centres: number[][];
  /** How sharp the certainty is: the typical distance of a sample from its own class's centre. */
  spread: number;
  /** For the model card (AI-15): samples per class, in class order. */
  samples: number[];
  /** Tested on someone else? Set by the trainer's test step (AI-15, the Fair Tester badge). */
  testedOnOthers: boolean;
}

export interface Guess {
  /** The closest class, or null when no class is sure enough. */
  classId: string | null;
  /** Per class (same order as the model's classes): how sure, 0–100, adding to 100. */
  certainty: number[];
}

const ID = /^c[1-6]$/;

/** What stops training, as codes the trainer screens turn into words; empty when it can train. */
export function trainingProblems(
  classes: readonly AiClass[],
  samples: readonly Sample[]
): string[] {
  const out: string[] = [];
  if (classes.length < MIN_CLASSES) out.push('ai_need_classes');
  if (classes.length > MAX_CLASSES) out.push('ai_too_many_classes');
  const ids = new Set(classes.map((c) => c.id));
  if (ids.size !== classes.length || classes.some((c) => !ID.test(c.id))) out.push('ai_same_class');
  if (classes.some((c) => !(ICON_NAMES as readonly string[]).includes(c.picture)))
    out.push('ai_need_picture');
  if (classes.some((c) => !c.name.trim() || c.name.length > MAX_NAME)) out.push('ai_need_name');
  const length = samples[0]?.features.length ?? 0;
  if (samples.some((s) => s.features.length !== length || !s.features.every(Number.isFinite)))
    out.push('ai_bad_sample');
  if (classes.some((c) => samples.filter((s) => s.classId === c.id).length < MIN_SAMPLES))
    out.push('ai_need_samples');
  return out;
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

function distance(a: readonly number[], b: readonly number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += ((a[i] ?? 0) - (b[i] ?? 0)) ** 2;
  return Math.sqrt(d);
}

/** Scale one sample's numbers the way the model was trained. */
function scaled(model: Pick<AiModel, 'mean' | 'scale'>, features: readonly number[]): number[] {
  return model.mean.map((m, i) => ((features[i] ?? 0) - m) / (model.scale[i] ?? 1));
}

/** Train a model on the device (seconds at most). Throws if trainingProblems isn't empty. */
export function train(
  trainer: AiTrainer,
  classes: readonly AiClass[],
  samples: readonly Sample[]
): AiModel {
  const problems = trainingProblems(classes, samples);
  if (problems.length) throw new Error(problems.join(', '));
  const used = samples.filter((s) => classes.some((c) => c.id === s.classId));
  const length = used[0]?.features.length ?? 0;
  const means: number[] = [];
  const scales: number[] = [];
  for (let i = 0; i < length; i++) {
    const col = used.map((s) => s.features[i] ?? 0);
    const m = mean(col);
    const sd = Math.sqrt(mean(col.map((x) => (x - m) ** 2)));
    // How much the number wobbles inside each class (pooled): a number that tells the classes
    // apart wobbles little inside them and so counts for more; pure noise counts for less.
    const within = Math.sqrt(
      mean(
        used.map((s) => {
          const own = used.filter((o) => o.classId === s.classId).map((o) => o.features[i] ?? 0);
          return ((s.features[i] ?? 0) - mean(own)) ** 2;
        })
      )
    );
    means.push(m);
    // A feature that never changes tells the classes nothing; scale 1 keeps it harmless.
    scales.push(sd > 1e-9 ? Math.max(within, sd * 0.05) : 1);
  }
  const base = { mean: means, scale: scales };
  const centres = classes.map((c) => {
    const own = used.filter((s) => s.classId === c.id).map((s) => scaled(base, s.features));
    return Array.from({ length }, (_, i) => mean(own.map((f) => f[i] ?? 0)));
  });
  const own = used.map((s) =>
    distance(scaled(base, s.features), centres[classes.findIndex((c) => c.id === s.classId)] ?? [])
  );
  return {
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    trainer,
    classes: classes.map((c) => ({ ...c })),
    mean: means,
    scale: scales,
    centres,
    spread: Math.max(mean(own), 1e-3),
    samples: classes.map((c) => used.filter((s) => s.classId === c.id).length),
    testedOnOthers: false
  };
}

/**
 * The model's guess for one sample: the closest class, and how sure it is of each class (closer
 * centres get more of the 100%). Below `sure` per cent, no class is chosen (the *sure enough at*
 * setting, AI-4).
 */
export function guess(model: AiModel, features: readonly number[], sure = DEFAULT_SURE): Guess {
  const x = scaled(model, features);
  const d = model.centres.map((c) => distance(x, c) / model.spread);
  // Closer centres weigh more (one over the distance squared): on a class's own examples it is
  // nearly 100% sure, and halfway between two classes it is about 50–50.
  const w = d.map((v) => 1 / (v * v + 0.01));
  const total = w.reduce((a, b) => a + b, 0);
  const certainty = roundTo100(w.map((v) => (100 * v) / total));
  const best = certainty.indexOf(Math.max(...certainty));
  return {
    classId: (certainty[best] ?? 0) >= sure ? (model.classes[best]?.id ?? null) : null,
    certainty
  };
}

/** Whole per cents that still add up to 100 (largest remainders get the spare points). */
export function roundTo100(values: readonly number[]): number[] {
  const floors = values.map(Math.floor);
  const spare = 100 - floors.reduce((a, b) => a + b, 0);
  const extra = new Set(
    values
      .map((v, i) => [v - Math.floor(v), i] as const)
      .sort((a, b) => b[0] - a[0] || a[1] - b[1])
      .slice(0, Math.max(spare, 0))
      .map(([, i]) => i)
  );
  return floors.map((f, i) => (extra.has(i) ? f + 1 : f));
}

/** The model card (AI-15): what it was trained on and who it was tested on. */
export interface ModelCard {
  trainer: AiTrainer;
  classes: { name: string; picture: string; samples: number }[];
  total: number;
  testedOnOthers: boolean;
}

export function modelCard(model: AiModel): ModelCard {
  return {
    trainer: model.trainer,
    classes: model.classes.map((c, i) => ({
      name: c.name,
      picture: c.picture,
      samples: model.samples[i] ?? 0
    })),
    total: model.samples.reduce((a, b) => a + b, 0),
    testedOnOthers: model.testedOnOthers
  };
}

const isNumbers = (v: unknown, length?: number): v is number[] =>
  Array.isArray(v) &&
  v.length <= MAX_FEATURES &&
  (length === undefined || v.length === length) &&
  v.every((n) => typeof n === 'number' && Number.isFinite(n));

/**
 * A model read from a program file or the device's storage, checked; null if it isn't one. A
 * shared program carries only these numbers and the class names (AI Lab §9).
 */
export function readModel(input: unknown): AiModel | null {
  if (typeof input !== 'object' || input === null) return null;
  const m = input as Record<string, unknown>;
  if (m['format'] !== MODEL_FORMAT || m['version'] !== MODEL_VERSION) return null;
  if (!(AI_TRAINERS as readonly unknown[]).includes(m['trainer'])) return null;
  const classes = m['classes'];
  if (!Array.isArray(classes) || classes.length < MIN_CLASSES || classes.length > MAX_CLASSES)
    return null;
  const ok = classes.every((c: unknown) => {
    if (typeof c !== 'object' || c === null) return false;
    const v = c as Record<string, unknown>;
    return (
      typeof v['id'] === 'string' &&
      ID.test(v['id']) &&
      typeof v['name'] === 'string' &&
      v['name'].trim().length > 0 &&
      v['name'].length <= MAX_NAME &&
      typeof v['picture'] === 'string' &&
      (ICON_NAMES as readonly string[]).includes(v['picture'])
    );
  });
  if (!ok || new Set(classes.map((c: { id: string }) => c.id)).size !== classes.length) return null;
  if (!isNumbers(m['mean'])) return null;
  const length = (m['mean'] as number[]).length;
  if (length === 0 || !isNumbers(m['scale'], length)) return null;
  if ((m['scale'] as number[]).some((s) => s <= 0)) return null;
  const centres = m['centres'];
  if (
    !Array.isArray(centres) ||
    centres.length !== classes.length ||
    !centres.every((c) => isNumbers(c, length))
  )
    return null;
  if (typeof m['spread'] !== 'number' || !(m['spread'] > 0) || !Number.isFinite(m['spread']))
    return null;
  const samples = m['samples'];
  if (
    !isNumbers(samples, classes.length) ||
    !samples.every((n) => Number.isInteger(n) && n >= 0 && n <= 10_000)
  )
    return null;
  if (typeof m['testedOnOthers'] !== 'boolean') return null;
  return {
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    trainer: m['trainer'] as AiTrainer,
    classes: classes.map((c: AiClass) => ({ id: c.id, name: c.name, picture: c.picture })),
    mean: [...(m['mean'] as number[])],
    scale: [...(m['scale'] as number[])],
    centres: (centres as number[][]).map((c) => [...c]),
    spread: m['spread'],
    samples: [...samples],
    testedOnOthers: m['testedOnOthers']
  };
}
