// Snapshots (electronics lab EL-30): one tap keeps the circuit's three views as pictures
// (breakout, breadboard, diagram; PNGs made on this phone) with the program and the circuit.
// Snapshots stay on the phone, newest first, at most MAX_SNAPSHOTS. They hold no name: the
// pictures show parts, wires and pins only, and the program goes as its code alone (the name
// a learner gave it could hold a name). Handing a snapshot in comes with EL-31.
import { type Circuit, circuitProblems } from '../../../../packages/circuit/src/model';
import type { LabView } from './view';
import { MAX_SERIAL_CSV } from './serial';

export const SNAPSHOT_FORMAT = 'robot-for-all-snapshot';
/** At most this many on the phone; the oldest goes when a new one is kept. */
export const MAX_SNAPSHOTS = 12;
/** The width of each picture in pixels: sharp on a phone, small enough to hand in. */
export const PICTURE_WIDTH = 1080;

export interface Snapshot {
  id: string;
  /** When it was taken (ms). */
  at: number;
  circuit: Circuit;
  /** The micro:bit's program as MicroPython, when one was chosen. */
  program: string | null;
  /** The last serial log on the phone as CSV, when the circuit has a micro:bit (EL-i3c). */
  serial?: string | null;
  /** Each view as a PNG data URL. */
  pictures: Record<LabView, string>;
}

/** The snapshot as one small file: the circuit and the program (the pictures go apart). */
export function snapshotFile(s: Pick<Snapshot, 'circuit' | 'program'>): string {
  return JSON.stringify({
    format: SNAPSHOT_FORMAT,
    version: 1,
    circuit: s.circuit,
    program: s.program
  });
}

/** A snapshot file, checked; null if it isn't one. */
export function readSnapshotFile(
  input: unknown
): { circuit: Circuit; program: string | null } | null {
  if (typeof input !== 'object' || input === null) return null;
  const f = input as Record<string, unknown>;
  if (f['format'] !== SNAPSHOT_FORMAT || f['version'] !== 1) return null;
  if (circuitProblems(f['circuit']).length) return null;
  const program = f['program'];
  if (program !== null && (typeof program !== 'string' || program.length > 100_000)) return null;
  return { circuit: f['circuit'] as Circuit, program };
}

const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

/** A kept snapshot, checked when read back from the phone's storage. */
export function isSnapshot(s: unknown): s is Snapshot {
  if (typeof s !== 'object' || s === null) return false;
  const v = s as Record<string, unknown>;
  const pics = v['pictures'] as Record<string, unknown> | undefined;
  return (
    typeof v['id'] === 'string' &&
    typeof v['at'] === 'number' &&
    (v['serial'] === undefined ||
      v['serial'] === null ||
      (typeof v['serial'] === 'string' && v['serial'].length <= MAX_SERIAL_CSV)) &&
    readSnapshotFile({
      format: SNAPSHOT_FORMAT,
      version: 1,
      circuit: v['circuit'],
      program: v['program']
    }) !== null &&
    typeof pics === 'object' &&
    pics !== null &&
    (['breakout', 'board', 'diagram'] as const).every(
      (k) => typeof pics[k] === 'string' && PNG.test(pics[k])
    )
  );
}

/** Newest first, the newest MAX_SNAPSHOTS only. */
export function keepNewest(list: readonly Snapshot[]): Snapshot[] {
  return [...list].sort((a, b) => b.at - a.at).slice(0, MAX_SNAPSHOTS);
}

/**
 * The style properties a picture needs. The lab draws with the site's stylesheet (colours from
 * the brand tokens); a picture of an SVG has no stylesheet, so these are copied onto each shape
 * (each is also an SVG presentation attribute).
 */
export const PICTURE_STYLES = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'display',
  'visibility',
  'font-family',
  'font-size',
  'font-weight',
  'text-anchor',
  'dominant-baseline'
] as const;

/**
 * Copies each shape's computed style onto its copy, and leaves out animations (a picture is
 * still) and anything hidden. `from` and `to` are the same tree: the drawn SVG and its clone.
 */
export function inlineStyles(
  from: Element,
  to: Element,
  styleOf: (e: Element) => Pick<CSSStyleDeclaration, 'getPropertyValue'>
): void {
  const a = [from, ...from.querySelectorAll('*')];
  const b = [to, ...to.querySelectorAll('*')];
  const drop: Element[] = [];
  a.forEach((src, i) => {
    const dst = b[i];
    if (!dst) return;
    const tag = src.tagName.toLowerCase();
    if (tag.startsWith('animate') || tag === 'set' || tag === 'title') {
      drop.push(dst);
      return;
    }
    // As presentation attributes, not a style attribute: the site's CSP refuses inline styles.
    const style = styleOf(src);
    for (const p of PICTURE_STYLES) {
      const v = style.getPropertyValue(p);
      if (v !== '') dst.setAttribute(p, v);
    }
    dst.removeAttribute('class');
  });
  for (const d of drop) d.remove();
}

/** The SVG as a standalone file at a fixed width, with its styles copied on. */
export function pictureSvg(svg: SVGSVGElement, width = PICTURE_WIDTH): string {
  const box = svg.viewBox.baseVal;
  const w = box.width || svg.clientWidth || 1;
  const h = box.height || svg.clientHeight || 1;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  inlineStyles(svg, copy, (e) => getComputedStyle(e));
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(Math.round((width * h) / w)));
  copy.removeAttribute('role');
  copy.removeAttribute('aria-label');
  return new XMLSerializer().serializeToString(copy);
}

/** Draws the SVG on a white canvas and gives its PNG as a data URL. */
export async function svgPicture(svg: SVGSVGElement, width = PICTURE_WIDTH): Promise<string> {
  const text = pictureSvg(svg, width);
  const img = new Image();
  const loaded = new Promise<void>((ok, fail) => {
    img.onload = () => ok();
    img.onerror = () => fail(new Error('picture'));
  });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await loaded;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || width;
  canvas.height = img.naturalHeight || width;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/** Where snapshots are kept: IndexedDB, since three pictures are too big for localStorage. */
export interface SnapshotStore {
  list(): Promise<Snapshot[]>;
  put(s: Snapshot): Promise<Snapshot[]>;
  remove(id: string): Promise<Snapshot[]>;
}

/** A store in memory, for tests and when the phone refuses IndexedDB. */
export function memorySnapshots(): SnapshotStore {
  let all: Snapshot[] = [];
  return {
    list: () => Promise.resolve(keepNewest(all)),
    put: (s) => {
      all = keepNewest([s, ...all.filter((x) => x.id !== s.id)]);
      return Promise.resolve(all);
    },
    remove: (id) => {
      all = all.filter((x) => x.id !== id);
      return Promise.resolve(keepNewest(all));
    }
  };
}

const DB = 'rfa-lab-snapshots';
const STORE = 'snapshots';

/** The phone's snapshot store; falls back to memory when IndexedDB can't be opened. */
export function browserSnapshots(): SnapshotStore {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error ?? new Error('snapshots'));
    }));
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (db) =>
        new Promise<T>((ok, fail) => {
          const req = fn(db.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => ok(req.result);
          req.onerror = () => fail(req.error ?? new Error('snapshots'));
        })
    );
  const list = async (): Promise<Snapshot[]> => {
    const all = await run<unknown[]>('readonly', (s) => s.getAll());
    return keepNewest(all.filter(isSnapshot));
  };
  return {
    list,
    async put(snap) {
      await run('readwrite', (s) => s.put(snap));
      const all = await run<unknown[]>('readonly', (s) => s.getAll());
      const sorted = all.filter(isSnapshot).sort((a, b) => b.at - a.at);
      for (const old of sorted.slice(MAX_SNAPSHOTS))
        await run('readwrite', (s) => s.delete(old.id));
      return list();
    },
    async remove(id) {
      await run('readwrite', (s) => s.delete(id));
      return list();
    }
  };
}
