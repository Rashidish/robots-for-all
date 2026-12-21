// The sound trainer's numbers (docs/specs/ai-lab.md AI-12): the microphone's sound is turned into
// numbers as it comes in and never kept. The page reads only the analyser's spectrum (how loud
// each pitch is, about 20 times a second); no audio samples are read, stored or played back, and
// speech is out of scope. A sound (a clap, a knock, a whistle, a bell) starts when the room gets
// much louder than its background and lasts SOUND_FRAMES frames; its numbers are how loud each
// of BANDS pitch bands was on average (compared with the loudest band) and how the loudness
// changed over the sound (four quarters, compared with its peak). Pure, so it can be tested.

/** Pitch bands, spaced like hearing (log scale), from LOW_HZ to HIGH_HZ. */
export const BANDS = 16;
export const LOW_HZ = 100;
export const HIGH_HZ = 8000;
/** Frames in one sound: 16 at 50 ms is 0.8 s. */
export const SOUND_FRAMES = 16;
export const FRAME_MS = 50;
/** A sound starts this many dB above the background. */
export const ONSET_DB = 15;
/** The quietest a frame counts as (the analyser's floor). */
export const FLOOR_DB = -100;

/** For each band, the analyser bins [from, to) it covers (at least one bin each). */
export function bandEdges(sampleRate: number, fftSize: number, bands = BANDS): [number, number][] {
  const binHz = sampleRate / fftSize;
  const bins = fftSize / 2;
  const ratio = (HIGH_HZ / LOW_HZ) ** (1 / bands);
  const edges: [number, number][] = [];
  let from = Math.max(1, Math.floor(LOW_HZ / binHz));
  for (let b = 0; b < bands; b++) {
    const hz = LOW_HZ * ratio ** (b + 1);
    const to = Math.min(bins, Math.max(from + 1, Math.round(hz / binHz)));
    edges.push([from, to]);
    from = Math.min(bins - 1, to);
  }
  return edges;
}

const toPower = (db: number) => 10 ** (Math.max(db, FLOOR_DB) / 10);
const toDb = (p: number) => Math.max(FLOOR_DB, 10 * Math.log10(Math.max(p, 1e-12)));

/** One frame: each band's loudness in dB (mean power of its bins) and the frame's loudness. */
export function frameBands(
  spectrumDb: ArrayLike<number>,
  edges: readonly [number, number][]
): { bands: number[]; loud: number } {
  let total = 0;
  const bands = edges.map(([from, to]) => {
    let p = 0;
    for (let i = from; i < to; i++) p += toPower(spectrumDb[i] ?? FLOOR_DB);
    total += p;
    return toDb(p / Math.max(1, to - from));
  });
  return { bands, loud: toDb(total) };
}

/**
 * The sound's numbers: BANDS band levels relative to the loudest band (0 down to -60, as 0..1
 * from quiet to loud), then four loudness quarters relative to the peak (also 0..1). 20 numbers.
 */
export function soundFeatures(frames: readonly { bands: number[]; loud: number }[]): number[] {
  const n = frames.length;
  if (!n) return [];
  const width = frames[0]?.bands.length ?? 0;
  const mean = Array.from({ length: width }, (_, b) =>
    toDb(frames.reduce((s, f) => s + toPower(f.bands[b] ?? FLOOR_DB), 0) / n)
  );
  const top = Math.max(...mean);
  const level = (db: number, ref: number) =>
    Math.round(Math.max(0, Math.min(1, 1 + (db - ref) / 60)) * 1000) / 1000;
  const peak = Math.max(...frames.map((f) => f.loud));
  const quarters = [0, 1, 2, 3].map((q) => {
    const part = frames.slice(Math.floor((q * n) / 4), Math.max(Math.floor(((q + 1) * n) / 4), 1));
    return toDb(part.reduce((s, f) => s + toPower(f.loud), 0) / Math.max(1, part.length));
  });
  return [...mean.map((db) => level(db, top)), ...quarters.map((db) => level(db, peak))];
}

/**
 * Listens frame by frame for one sound: keeps a slowly moving background level while it's quiet,
 * starts a sound when a frame is ONSET_DB louder than it, and hands back the sound's numbers once
 * SOUND_FRAMES frames are in. Holds no more than one sound's band levels, and drops them then.
 */
export class SoundCatcher {
  private background: number | null = null;
  private frames: { bands: number[]; loud: number }[] = [];
  private catching = false;

  /** True while a sound is being caught. */
  get busy(): boolean {
    return this.catching;
  }

  /** How loud the room is behind the sounds, in dB (null until the first frame). */
  get quiet(): number | null {
    return this.background;
  }

  /** Adds a frame; returns the sound's numbers when one is complete, else null. */
  add(frame: { bands: number[]; loud: number }): number[] | null {
    if (!this.catching) {
      if (this.background === null) {
        this.background = frame.loud;
        return null;
      }
      if (frame.loud >= this.background + ONSET_DB) {
        this.catching = true;
        this.frames = [frame];
        return null;
      }
      // The background follows the room slowly, and falls faster than it rises.
      const k = frame.loud < this.background ? 0.3 : 0.05;
      this.background += (frame.loud - this.background) * k;
      return null;
    }
    this.frames.push(frame);
    if (this.frames.length < SOUND_FRAMES) return null;
    const features = soundFeatures(this.frames);
    this.frames = [];
    this.catching = false;
    return features;
  }

  clear(): void {
    this.frames = [];
    this.catching = false;
  }
}
