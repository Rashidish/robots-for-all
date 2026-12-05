// A photo of the build, made safe on the phone before it is kept (submissions spec §3.2, FR-S4):
// shrunk to a long edge of 1280 px, every face found blurred, and saved again as WebP (or JPEG
// where WebP can't be made) at about 150 KB. Drawing on a canvas and saving again keeps only the
// pixels: location and all other EXIF data are gone. Faces are pixelated in large blocks, which
// can't be undone.
import { blurArea, fit } from './faces-core';
import type { FaceFinder } from './faces';

/** About 150 KB each (§3.2); the files service takes up to 200 KB. */
export const PHOTO_BYTES = 153_600;

export interface Photo {
  bytes: Uint8Array;
  type: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  /** "blurred" when a face was found and blurred, "passed" when none was, "off" when not checked. */
  faceCheck: 'passed' | 'blurred' | 'off';
  faces: number;
}

/** Pixelates an area of the canvas in blocks about a sixth of its width. */
export function pixelate(
  ctx: CanvasRenderingContext2D,
  area: { x: number; y: number; w: number; h: number }
): void {
  if (area.w < 1 || area.h < 1) return;
  const block = Math.max(6, Math.round(Math.max(area.w, area.h) / 6));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.ceil(area.w / block));
  small.height = Math.max(1, Math.ceil(area.h / block));
  const s = small.getContext('2d');
  if (!s) return;
  s.imageSmoothingEnabled = true;
  s.imageSmoothingQuality = 'high';
  s.drawImage(ctx.canvas, area.x, area.y, area.w, area.h, 0, 0, small.width, small.height);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, small.width, small.height, area.x, area.y, area.w, area.h);
  ctx.restore();
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Saves the canvas at about PHOTO_BYTES: lower quality first, then smaller. */
async function save(canvas: HTMLCanvasElement): Promise<{ blob: Blob; canvas: HTMLCanvasElement }> {
  let current = canvas;
  for (let round = 0; round < 6; round++) {
    for (const q of [0.82, 0.72, 0.62, 0.52, 0.42]) {
      let blob = await encode(current, 'image/webp', q);
      if (!blob || blob.type !== 'image/webp') blob = await encode(current, 'image/jpeg', q);
      if (blob && blob.size <= PHOTO_BYTES) return { blob, canvas: current };
    }
    const next = document.createElement('canvas');
    next.width = Math.max(1, Math.round(current.width * 0.8));
    next.height = Math.max(1, Math.round(current.height * 0.8));
    next.getContext('2d')?.drawImage(current, 0, 0, next.width, next.height);
    current = next;
  }
  throw new Error('photo too large');
}

/**
 * Makes a picked or taken photo safe to keep. `findFaces` is the face check; null only when the
 * back-office face blur switch is off (SUB-1c2): faces are then kept and the photo says "off".
 */
export async function preparePhoto(file: Blob, findFaces: FaceFinder | null): Promise<Photo> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const size = fit(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(bitmap, 0, 0, size.w, size.h);
  bitmap.close();
  const faces = findFaces ? await findFaces(canvas) : [];
  for (const f of faces) pixelate(ctx, blurArea(f, size.w, size.h));
  const { blob, canvas: out } = await save(canvas);
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    type: blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg',
    width: out.width,
    height: out.height,
    faceCheck: !findFaces ? 'off' : faces.length > 0 ? 'blurred' : 'passed',
    faces: faces.length
  };
}
