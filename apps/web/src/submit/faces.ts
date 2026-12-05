// The on-device face check (submissions spec §3.2, SUB-1c1): MediaPipe's BlazeFace "back" model
// run with TensorFlow.js on the phone's processor, in WebAssembly (about ten times faster than
// plain JavaScript; plain JavaScript where WebAssembly can't run). Loaded only when a learner adds
// a photo, from our own domain (/models/), and kept by the service worker for offline use.
// Nothing leaves the phone. Built into its own chunk ("facecheck"), so other pages never
// download it.
import {
  browser,
  cast,
  dispose,
  div,
  env,
  expandDims,
  ready,
  setBackend,
  sub,
  tidy,
  type Tensor
} from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { type GraphModel, loadGraphModel } from '@tensorflow/tfjs-converter';
import { type Box, decode, dropOverlaps, INPUT, place, regions } from './faces-core';

/** The model's folder carries its version, so a cached copy is always the right one. */
export const MODEL_URL = '/models/blazeface-back-1/model.json';
/** TensorFlow.js's WebAssembly files, the same version as the package (checked by a test). */
export const WASM_DIR = '/models/tfjs-wasm-4.22.0/';

export type FaceFinder = (photo: HTMLCanvasElement) => Promise<Box[]>;

let loading: Promise<GraphModel> | null = null;

/** Loads the model once; a failure (offline on first use) can be tried again later. */
async function model(): Promise<GraphModel> {
  loading ??= (async () => {
    // One thread: threads need a cross-origin isolated page, and one is enough for a photo.
    env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
    setWasmPaths(WASM_DIR);
    if (!(await setBackend('wasm').catch(() => false))) await setBackend('cpu');
    await ready();
    return loadGraphModel(MODEL_URL);
  })().catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

const OUTPUTS = ['Identity', 'Identity_1', 'Identity_2', 'Identity_3'];

/** Faces on a photo, in the photo's pixels. Throws when the model can't be loaded. */
export async function loadFaceFinder(): Promise<FaceFinder> {
  const m = await model();
  const view = document.createElement('canvas');
  view.width = INPUT;
  view.height = INPUT;
  const ctx = view.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  return async (photo) => {
    const found: Box[] = [];
    for (const r of regions(photo.width, photo.height)) {
      const s = INPUT / r.size;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, INPUT, INPUT);
      ctx.setTransform(s, 0, 0, s, -r.x * s, -r.y * s);
      ctx.drawImage(photo, 0, 0);
      const outs = tidy(() => {
        // The model takes pixels scaled to -1…1.
        const input = expandDims(sub(div(cast(browser.fromPixels(view), 'float32'), 127.5), 1), 0);
        return m.execute(input, OUTPUTS) as Tensor[];
      });
      const [s8, s16, b8, b16] = await Promise.all(outs.map((t) => t.data()));
      dispose(outs);
      if (!s8 || !s16 || !b8 || !b16) continue;
      const scores = new Float32Array(s8.length + s16.length);
      scores.set(s8);
      scores.set(s16, s8.length);
      const boxes = new Float32Array(b8.length + b16.length);
      boxes.set(b8);
      boxes.set(b16, b8.length);
      for (const b of decode(scores, boxes)) found.push(place(b, r));
    }
    return dropOverlaps(found);
  };
}
