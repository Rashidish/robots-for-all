// Junior stories voices (junior-stories spec §5, step 4). A child's line is recorded for at most
// 5 seconds; the microphone is released as soon as recording stops. The natural recording stays
// in memory only, while the child picks one of six cartoon voices; only the cartoon voice is
// stored, on this phone (IndexedDB), never uploaded and never sent to any AI. Everyone, adults
// too, gets a cartoon voice (owner, 2026-11-29: no natural-voice switch).
import type { Voice } from '../../../../packages/sim/src/stories';

export const MAX_MS = 5000;
/** The shortest recording, so a quick tap on Stop still leaves something to hear. */
export const MIN_MS = 400;
/** Stored lines are mono at this rate: small, and enough for a voice. */
export const RATE = 16000;

/**
 * Each cartoon voice: speed (which also moves the pitch), a ring modulation that roughens the
 * voice (it hides who is speaking), and a low-pass filter that smooths it. Turned down two
 * steps after the owner's tests (2026-11-29), when the words were hard to make out. Boy and Girl are
 * cartoon voices: pitched and roughened enough that they don't sound like the child.
 */
export const FILTERS: Record<
  Voice,
  { rate: number; ring: number; depth: number; lowpass: number }
> = {
  giant: { rate: 0.85, ring: 30, depth: 0.1, lowpass: 4200 },
  mouse: { rate: 1.42, ring: 0, depth: 0, lowpass: 8000 },
  robot: { rate: 1, ring: 50, depth: 0.35, lowpass: 7000 },
  bee: { rate: 1.15, ring: 18, depth: 0.2, lowpass: 7000 },
  boy: { rate: 0.92, ring: 30, depth: 0.15, lowpass: 5500 },
  girl: { rate: 1.2, ring: 30, depth: 0.15, lowpass: 6000 }
};

/** A WAV file (16-bit mono) from samples between -1 and 1. */
export function encodeWav(samples: Float32Array, rate = RATE): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => {
    const c = Math.max(-1, Math.min(1, x));
    v.setInt16(44 + i * 2, c < 0 ? c * 0x8000 : c * 0x7fff, true);
  });
  return buf;
}

/** Turns a recording into one cartoon voice, on the phone (Web Audio, no download). */
export async function cartoon(raw: AudioBuffer, voice: Voice): Promise<Float32Array> {
  const f = FILTERS[voice];
  const length = Math.ceil((raw.duration / f.rate) * RATE);
  const ctx = new OfflineAudioContext(1, Math.max(1, length), RATE);
  const src = ctx.createBufferSource();
  src.buffer = raw;
  src.playbackRate.value = f.rate;
  // Ring modulation: the voice's loudness is swung by a low tone.
  const ring = ctx.createGain();
  ring.gain.value = 1 - f.depth;
  if (f.ring > 0 && f.depth > 0) {
    const osc = ctx.createOscillator();
    const amount = ctx.createGain();
    osc.frequency.value = f.ring;
    amount.gain.value = f.depth;
    osc.connect(amount).connect(ring.gain);
    osc.start();
  }
  const smooth = ctx.createBiquadFilter();
  smooth.type = 'lowpass';
  smooth.frequency.value = f.lowpass;
  src.connect(ring).connect(smooth).connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  return out.getChannelData(0).slice();
}

export interface Recording {
  /** Ends early; otherwise recording stops by itself after 5 seconds. */
  stop(): void;
  /** The natural recording, decoded in memory; the microphone is already released. */
  done: Promise<AudioBuffer>;
}

/** Records up to 5 seconds; the microphone is on only while recording. */
export async function record(maxMs = MAX_MS): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream);
  } catch (err) {
    release();
    throw err;
  }
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.start();
  const started = Date.now();
  const timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), maxMs);
  const done = stopped.then(async () => {
    clearTimeout(timer);
    release();
    const data = await new Blob(chunks).arrayBuffer();
    chunks.length = 0;
    const ctx = new AudioContext();
    try {
      return await ctx.decodeAudioData(data);
    } finally {
      void ctx.close();
    }
  });
  return {
    // A tap on Stop straight away still keeps a moment of sound, so there is something to hear.
    stop: () => {
      const wait = Math.max(0, MIN_MS - (Date.now() - started));
      setTimeout(() => rec.state !== 'inactive' && rec.stop(), wait);
    },
    done
  };
}

/** A kept line: only the cartoon voice, for one owner (a learner, or an adult) on this phone. */
export interface Line {
  id: string;
  owner: string;
  voice: Voice;
  wav: ArrayBuffer;
  savedAt: number;
}

export interface LineStore {
  get(id: string): Promise<Line | undefined>;
  put(line: Line): Promise<void>;
  remove(id: string): Promise<void>;
  owners(): Promise<string[]>;
  /** Deletes everything one owner recorded (sign-out, or the parent switched it off). */
  removeOwner(owner: string): Promise<void>;
}

export function memoryLines(): LineStore {
  const lines = new Map<string, Line>();
  return {
    get: async (id) => lines.get(id),
    put: async (line) => void lines.set(line.id, line),
    remove: async (id) => void lines.delete(id),
    owners: async () => [...new Set([...lines.values()].map((l) => l.owner))],
    removeOwner: async (owner) => {
      for (const [id, l] of lines) if (l.owner === owner) lines.delete(id);
    }
  };
}

/** IndexedDB "rfa-story-voices"; memory where IndexedDB is blocked (the lines last this visit). */
export function browserLines(): LineStore {
  let opened: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opened ??= new Promise((resolve, reject) => {
      const req = indexedDB.open('rfa-story-voices', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('lines', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB'));
    }));
  const tx = <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) =>
    db().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const req = work(d.transaction('lines', mode).objectStore('lines'));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error('IndexedDB'));
        })
    );
  const fallback = memoryLines();
  const safe =
    <A extends unknown[], R>(real: (...a: A) => Promise<R>, mem: (...a: A) => Promise<R>) =>
    async (...a: A) => {
      try {
        return await real(...a);
      } catch {
        return mem(...a);
      }
    };
  const all = () => tx<Line[]>('readonly', (s) => s.getAll() as IDBRequest<Line[]>);
  return {
    get: safe((id: string) => tx<Line | undefined>('readonly', (s) => s.get(id)), fallback.get),
    put: safe(async (line: Line) => void (await tx('readwrite', (s) => s.put(line))), fallback.put),
    remove: safe(
      async (id: string) => void (await tx('readwrite', (s) => s.delete(id))),
      fallback.remove
    ),
    owners: safe(async () => [...new Set((await all()).map((l) => l.owner))], fallback.owners),
    removeOwner: safe(async (owner: string) => {
      for (const l of await all())
        if (l.owner === owner) await tx('readwrite', (s) => s.delete(l.id));
    }, fallback.removeOwner)
  };
}

/** Plays a kept line. */
export async function playLine(line: Line): Promise<void> {
  const ctx = new AudioContext();
  try {
    const buf = await ctx.decodeAudioData(line.wav.slice(0));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
    await new Promise((r) => (src.onended = r));
  } finally {
    void ctx.close();
  }
}
