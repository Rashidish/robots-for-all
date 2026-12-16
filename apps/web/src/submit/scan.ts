// One page of a learner's paper script, made safe on the teacher's phone before it is kept
// (assessment FR-M6, ASM-9b): shrunk to a long edge of 1600 px (enough to read handwriting),
// turned grey, the name area painted over in solid black so it can't be recovered, and saved
// again as WebP (or JPEG) at about 150 KB. Drawing on a canvas keeps only the pixels: location
// and other EXIF data are gone. Pages wait on the phone (IndexedDB) until they are sent.

/** About 150 KB a page (FR-M6); the files service takes up to 200 KB. */
export const SCAN_BYTES = 153_600;
/** Long edge of a saved page. */
export const SCAN_EDGE = 1600;

/** The band painted over the name area, as fractions of the page's height (full width). */
export interface NameBand {
  top: number;
  height: number;
}
/** Most answer sheets and scripts carry the name at the top. */
export const DEFAULT_BAND: NameBand = { top: 0, height: 0.12 };

/** A band kept on the page: at least 4% high, never past the bottom. */
export function clampBand(b: NameBand): NameBand {
  const height = Math.min(1, Math.max(0.04, Number.isFinite(b.height) ? b.height : 0.12));
  const top = Math.min(1 - height, Math.max(0, Number.isFinite(b.top) ? b.top : 0));
  return { top, height };
}

/** The band in pixels of a page `w` × `h`, rounded outwards so no name pixel is left. */
export function bandRect(b: NameBand, w: number, h: number) {
  const c = clampBand(b);
  const y = Math.floor(c.top * h);
  return { x: 0, y, w, h: Math.min(h - y, Math.ceil(c.height * h) + 1) };
}

/** The size a page is drawn at: the long edge at most SCAN_EDGE. */
export function scanSize(w: number, h: number): { w: number; h: number } {
  const scale = Math.min(1, SCAN_EDGE / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Turns the canvas grey in place: smaller files, and colour adds nothing to a script. */
export function toGrey(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(
      0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0)
    );
    data[i] = y;
    data[i + 1] = y;
    data[i + 2] = y;
  }
}

export interface ScanPage {
  bytes: Uint8Array;
  type: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Draws a page with the name band painted over (also used for the preview). */
export async function drawPage(file: Blob, band: NameBand): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const size = scanSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(bitmap, 0, 0, size.w, size.h);
  bitmap.close();
  const image = ctx.getImageData(0, 0, size.w, size.h);
  toGrey(image.data);
  ctx.putImageData(image, 0, 0);
  const r = bandRect(band, size.w, size.h);
  ctx.fillStyle = 'black';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  return canvas;
}

/** Makes a page safe to keep: grey, the name band painted over, about SCAN_BYTES. */
export async function prepareScan(file: Blob, band: NameBand): Promise<ScanPage> {
  let current = await drawPage(file, band);
  for (let round = 0; round < 6; round++) {
    for (const q of [0.8, 0.7, 0.6, 0.5, 0.4]) {
      let blob = await encode(current, 'image/webp', q);
      if (!blob || blob.type !== 'image/webp') blob = await encode(current, 'image/jpeg', q);
      if (blob && blob.size <= SCAN_BYTES)
        return {
          bytes: new Uint8Array(await blob.arrayBuffer()),
          type: blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg',
          width: current.width,
          height: current.height
        };
    }
    const next = document.createElement('canvas');
    next.width = Math.max(1, Math.round(current.width * 0.85));
    next.height = Math.max(1, Math.round(current.height * 0.85));
    next.getContext('2d')?.drawImage(current, 0, 0, next.width, next.height);
    current = next;
  }
  throw new Error('page too large');
}

/** A page waiting on the phone to be sent. */
export interface QueuedScan {
  id: string;
  allocation: string;
  learner: string;
  page: number;
  type: 'image/webp' | 'image/jpeg';
  bytes: Uint8Array;
  taken_at: string;
}

export interface ScanStore {
  all(): Promise<QueuedScan[]>;
  put(s: QueuedScan): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The queue key: a page taken again replaces the one still waiting. */
export const scanId = (allocation: string, learner: string, page: number) =>
  `${allocation}:${learner}:${page}`;

export interface ScanSendResult {
  sent: number;
  left: number;
  signedOut: boolean;
  /** The server's reason for the first page it refused (the page is dropped). */
  refused: string | null;
}

/**
 * Sends the waiting pages of one allocation. A refused session stops and keeps the pages; a page
 * the server refuses (scans switched off, the learner no longer on the task) is dropped with its
 * reason; a network failure stops and keeps the rest for later.
 */
export async function sendScans(
  store: ScanStore,
  allocation: string,
  token: string,
  doFetch: typeof fetch
): Promise<ScanSendResult> {
  const waiting = (await store.all())
    .filter((s) => s.allocation === allocation)
    .sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  let sent = 0;
  let refused: string | null = null;
  for (const s of waiting) {
    let res: Response;
    try {
      res = await doFetch('/files/scan', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': s.type,
          'x-rfa-scan': JSON.stringify({
            allocation: s.allocation,
            learner: s.learner,
            page: s.page,
            covered: true
          })
        },
        body: s.bytes as Uint8Array<ArrayBuffer>
      });
    } catch {
      break;
    }
    if (res.status === 401) return { sent, left: waiting.length - sent, signedOut: true, refused };
    if (res.ok) {
      await store.remove(s.id);
      sent += 1;
      continue;
    }
    if (res.status >= 500 || res.status === 429) break;
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    refused ??= typeof body?.error === 'string' ? body.error : String(res.status);
    await store.remove(s.id);
  }
  const left = (await store.all()).filter((s) => s.allocation === allocation).length;
  return { sent, left, signedOut: false, refused };
}

/** IndexedDB store "rfa-scans", with a memory fallback where IndexedDB can't open. */
export function browserScans(): ScanStore {
  const memory = new Map<string, QueuedScan>();
  const open = (): Promise<IDBDatabase | null> =>
    new Promise((resolve) => {
      try {
        const req = indexedDB.open('rfa-scans', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('scans', { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  const run = async <T>(
    mode: IDBTransactionMode,
    work: (s: IDBObjectStore) => IDBRequest<T>
  ): Promise<T | null> => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      const req = work(db.transaction('scans', mode).objectStore('scans'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  };
  return {
    async all() {
      return (
        (await run('readonly', (s) => s.getAll() as IDBRequest<QueuedScan[]>)) ?? [
          ...memory.values()
        ]
      );
    },
    async put(s) {
      memory.set(s.id, s);
      await run('readwrite', (st) => st.put(s));
    },
    async remove(id) {
      memory.delete(id);
      await run('readwrite', (s) => s.delete(id));
    }
  };
}
