import { describe, expect, it } from 'vitest';
import {
  BANDS,
  bandEdges,
  FLOOR_DB,
  frameBands,
  SOUND_FRAMES,
  SoundCatcher,
  soundFeatures
} from './sound';
import { MAX_FEATURES } from './model';

const RATE = 48000;
const FFT = 1024;
const edges = bandEdges(RATE, FFT);

/** A spectrum (dB per bin) with one tone loud at `hz` over a quiet room. */
function spectrum(hz: number | null, loud = -20, quiet = -90): Float32Array {
  const s = new Float32Array(FFT / 2).fill(quiet);
  if (hz !== null) {
    const bin = Math.round(hz / (RATE / FFT));
    for (let i = bin - 1; i <= bin + 1; i++) s[i] = loud;
  }
  return s;
}

describe('the sound trainer’s numbers (AI-12)', () => {
  it('splits 100 Hz to 8 kHz into 16 bands, low to high, each at least one bin', () => {
    expect(edges).toHaveLength(BANDS);
    for (const [from, to] of edges) expect(to).toBeGreaterThan(from);
    for (let i = 1; i < edges.length; i++)
      expect(edges[i]?.[0]).toBeGreaterThanOrEqual(edges[i - 1]?.[0] ?? 0);
    expect((edges.at(-1)?.[1] ?? 0) * (RATE / FFT)).toBeLessThanOrEqual(8100);
  });

  it('puts a whistle high and a knock low', () => {
    const high = frameBands(spectrum(3000), edges).bands;
    const low = frameBands(spectrum(200), edges).bands;
    const loudest = (b: number[]) => b.indexOf(Math.max(...b));
    expect(loudest(high)).toBeGreaterThan(10);
    expect(loudest(low)).toBeLessThan(4);
  });

  it('gives 20 numbers between 0 and 1, within the model’s limit', () => {
    const frames = Array.from({ length: SOUND_FRAMES }, () => frameBands(spectrum(1000), edges));
    const f = soundFeatures(frames);
    expect(f).toHaveLength(BANDS + 4);
    expect(f.length).toBeLessThanOrEqual(MAX_FEATURES);
    for (const v of f) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(soundFeatures([])).toEqual([]);
  });

  it('tells a short clap from a long whistle by how the loudness fades', () => {
    const clap = Array.from({ length: SOUND_FRAMES }, (_, i) =>
      frameBands(spectrum(i < 2 ? 1500 : null), edges)
    );
    const whistle = Array.from({ length: SOUND_FRAMES }, () => frameBands(spectrum(1500), edges));
    const lastQuarter = (f: number[]) => f.at(-1) ?? 0;
    expect(lastQuarter(soundFeatures(whistle))).toBe(1);
    expect(lastQuarter(soundFeatures(clap))).toBeLessThan(0.2);
  });

  it('waits for a sound well above the room, then hands back one sound and forgets it', () => {
    const catcher = new SoundCatcher();
    const quiet = frameBands(spectrum(null), edges);
    for (let i = 0; i < 10; i++) expect(catcher.add(quiet)).toBeNull();
    expect(catcher.busy).toBe(false);
    // A little louder than the room is not a sound.
    expect(catcher.add(frameBands(spectrum(500, -80), edges))).toBeNull();
    expect(catcher.busy).toBe(false);
    const loud = frameBands(spectrum(500), edges);
    let out: number[] | null = null;
    for (let i = 0; i < SOUND_FRAMES; i++) out = catcher.add(loud);
    expect(out).toHaveLength(BANDS + 4);
    expect(catcher.busy).toBe(false);
    expect(catcher.quiet).toBeGreaterThan(FLOOR_DB);
  });
});
