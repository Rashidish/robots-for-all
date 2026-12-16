// Configuration → Voices → Read to me files (docs/specs/voice.md VO-5; VO-a2b2). Files made with
// `npm run voice-make` on our own machine come in here: the upload opens a pull request with the
// narration file and its recordings, still unreviewed; a reviewer then listens to every page in
// full and approves, which opens a pull request setting `reviewed_by`. A person merges each on
// GitHub after CI, and the site's build checks the file again (read/narration.ts).

/** Kinds that have Read to me files. */
export const NARRATION_KINDS = [
  'cyber',
  'machines',
  'electronics',
  'lessons',
  'home',
  'courses'
] as const;
export type NarrationKind = (typeof NARRATION_KINDS)[number];

/** content/<kind>/<id>/narration/<lang>.json (a course module: content/courses/modules/<id>, VO-d4) */
export const NARRATION_FILE =
  /^content\/(cyber|machines|electronics|lessons|home|courses\/modules)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/narration\/([a-z]{2,3})\.json$/;
/** A recording beside it (the same names the site accepts). */
export const NARRATION_AUDIO =
  /^content\/(cyber|machines|electronics|lessons|home|courses\/modules)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/narration\/([a-z0-9]+(?:-[a-z0-9]+)*\.(?:opus|ogg|mp3|m4a))$/;
const AUDIO_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(opus|ogg|mp3|m4a)$/;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LANG = /^[a-z]{2,3}$/;

/** The player's limit per page recording (read/narration.ts). */
export const PAGE_AUDIO_MAX_BYTES = 600 * 1024;
/** At most this much in one upload, so a pull request stays small. */
export const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

export const AUDIO_TYPES: Record<string, string> = {
  opus: 'audio/ogg',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4'
};

export interface NarrationPage {
  audio: string;
  mp3?: string;
  starts: number[];
}

export interface Narration {
  voice: 'recorded' | 'ai';
  credit: string;
  reviewed_by: string | null;
  text_hash: string;
  pages: NarrationPage[];
}

export interface NarrationRef {
  kind: NarrationKind;
  id: string;
  lang: string;
  /** content/<kind>/<id>/narration */
  folder: string;
  path: string;
}

/** Where a narration file lives, or null if the path is not one. */
export function narrationRef(path: string): NarrationRef | null {
  const m = NARRATION_FILE.exec(path);
  if (!m) return null;
  const [, at, id, lang] = m as unknown as [string, string, string, string];
  const kind = (at === 'courses/modules' ? 'courses' : at) as NarrationKind;
  return { kind, id, lang, folder: `content/${at}/${id}/narration`, path };
}

/** The ref for a kind, id and language typed on the upload form, or the first thing wrong. */
export function refFor(kind: string, id: string, lang: string): NarrationRef | { error: string } {
  if (!(NARRATION_KINDS as readonly string[]).includes(kind)) return { error: 'Choose a kind.' };
  if (!ID.test(id))
    return { error: 'The id is the topic or lesson folder name, e.g. one-time-codes.' };
  if (!LANG.test(lang)) return { error: 'The language is a code, e.g. en.' };
  const at = kind === 'courses' ? 'courses/modules' : kind;
  return narrationRef(`content/${at}/${id}/narration/${lang}.json`) as NarrationRef;
}

/** Every audio file a narration names (Opus and MP3), in page order. */
export const audioOf = (n: Narration): string[] =>
  n.pages.flatMap((p) => (p.mp3 ? [p.audio, p.mp3] : [p.audio]));

/** Problems with a narration file's own lines, in plain words. */
export function narrationProblems(data: unknown): string[] {
  const out: string[] = [];
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return ['It is not a narration file.'];
  const n = data as Partial<Narration>;
  if (n.voice !== 'recorded' && n.voice !== 'ai') out.push('voice must be "recorded" or "ai".');
  if (typeof n.credit !== 'string' || !n.credit.trim()) out.push('It needs a credit.');
  if (typeof n.text_hash !== 'string' || !/^[0-9a-f]{64}$/.test(n.text_hash)) {
    out.push('It needs the text_hash voice-make writes.');
  }
  if (!Array.isArray(n.pages) || n.pages.length === 0) {
    out.push('It needs at least one page.');
    return out;
  }
  n.pages.forEach((p, i) => {
    if (typeof p?.audio !== 'string' || !AUDIO_NAME.test(p.audio)) {
      out.push(`Page ${i + 1}: audio must be a file name such as page-${i + 1}.opus.`);
    }
    if (p?.mp3 !== undefined && (typeof p.mp3 !== 'string' || !/^[a-z0-9-]+\.mp3$/.test(p.mp3))) {
      out.push(`Page ${i + 1}: mp3 must be a file name ending in .mp3.`);
    }
    const starts = p?.starts;
    if (
      !Array.isArray(starts) ||
      starts.length === 0 ||
      starts.some((t, j) => typeof t !== 'number' || t < 0 || (j > 0 && t < (starts[j - 1] ?? 0)))
    ) {
      out.push(`Page ${i + 1}: starts must be seconds, never going back.`);
    }
  });
  return out;
}

export interface UploadFile {
  name: string;
  size: number;
}

/**
 * Checks an upload before a pull request is opened: the narration file is unreviewed and right,
 * and the recordings are exactly the ones it names, each small enough for a phone.
 */
export function uploadProblems(narration: unknown, files: readonly UploadFile[]): string[] {
  const out = narrationProblems(narration);
  if (out.length > 0) return out;
  const n = narration as Narration;
  if (n.reviewed_by !== null) {
    out.push('reviewed_by must be null: a file is approved here only after someone listens to it.');
  }
  const named = new Set(audioOf(n));
  const given = new Map(files.map((f) => [f.name, f]));
  for (const name of named) if (!given.has(name)) out.push(`${name} is missing.`);
  for (const f of files) {
    if (!named.has(f.name)) out.push(`${f.name} is not named in the narration file.`);
    else if (f.size > PAGE_AUDIO_MAX_BYTES) {
      out.push(`${f.name} is ${Math.round(f.size / 1024)} KB; a page may be at most 600 KB.`);
    }
  }
  const total = files.reduce((t, f) => t + f.size, 0);
  if (total > UPLOAD_MAX_BYTES) out.push('The upload is over 20 MB; send it in parts.');
  return out;
}

/** The narration file approved by a reviewer: only reviewed_by changes. */
export function approved(text: string, reviewer: string): string {
  const data = JSON.parse(text) as Narration;
  return `${JSON.stringify({ ...data, reviewed_by: reviewer }, null, 2)}\n`;
}

/** Bytes to base64, in chunks (a Worker has no Buffer). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(out);
}

/** A short branch name for a narration change. */
export const narrationBranch = (ref: NarrationRef, what: 'add' | 'approve', now = new Date()) =>
  `admin/narration-${what}-${ref.kind}-${ref.id}-${ref.lang}-${now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(0, 15)}`;
