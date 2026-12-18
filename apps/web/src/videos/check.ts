// Orientation videos (board-care spec OV-1 to OV-6): content/videos/<id>/video.json plus the
// video, captions and a transcript in the same folder, checked when the site is built. Light
// and our own: served from our domain, at most 6 MB, 30 to 120 seconds, captions and a
// transcript in English first (other languages from the files present). Reviewed like lessons:
// the live site shows a published video only once reviewed and not withdrawn.

export const PLACES = ['lab', 'editor', 'board-care'] as const;
export type Place = (typeof PLACES)[number];
export const STATUSES = ['draft', 'in_review', 'published'] as const;
export const MAX_BYTES = 6 * 1024 * 1024;
export const MIN_SECONDS = 30;
export const MAX_SECONDS = 120;
const VIDEO_FILE = /^video\.(webm|mp4)$/;
const FIELDS = ['id', 'status', 'reviewed_by', 'place', 'file', 'bytes', 'seconds', 'languages'];

export interface VideoSpec {
  id: string;
  status: (typeof STATUSES)[number];
  reviewed_by: string | null;
  place: Place;
  file: string;
  /** The video's size, checked against the file by the content test. */
  bytes: number;
  seconds: number;
  /**
   * Each other language's captions and transcript, reviewed by someone who reads it (OV-a2b):
   * the live site offers a language only once it is published.
   */
  languages?: Record<string, { status: (typeof STATUSES)[number]; reviewed_by: string | null }>;
}

/** The names of the files in a video's folder. */
export type Folder = readonly string[];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every problem in a video's folder, as "<path>: <message>". */
export function videoProblems(id: string, spec: unknown, folder: Folder): string[] {
  if (!isObject(spec)) return ['$: must be an object'];
  const out: string[] = [];
  for (const k of Object.keys(spec)) if (!FIELDS.includes(k)) out.push(`$.${k}: is not a field`);
  if (spec['id'] !== id) out.push('$.id: must match the folder name');
  if (!/^[a-z]+(-[a-z]+)*$/.test(id)) out.push('$.id: lowercase words joined by -');
  if (!(STATUSES as readonly unknown[]).includes(spec['status']))
    out.push('$.status: is required (draft, in_review or published)');
  const by = spec['reviewed_by'];
  if (by !== null && (typeof by !== 'string' || !by.trim()))
    out.push("$.reviewed_by: is required (null, or the reviewer's name)");
  else if (spec['status'] === 'published' && by === null)
    out.push('$.reviewed_by: a published video names its reviewer');
  if (!(PLACES as readonly unknown[]).includes(spec['place']))
    out.push(`$.place: one of ${PLACES.join(', ')}`);
  const file = spec['file'];
  if (typeof file !== 'string' || !VIDEO_FILE.test(file))
    out.push('$.file: video.webm or video.mp4');
  else if (!folder.includes(file)) out.push(`$.file: ${file} is not in the folder`);
  const bytes = spec['bytes'];
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes <= 0)
    out.push("$.bytes: the video's size in bytes");
  else if (bytes > MAX_BYTES) out.push('$.bytes: at most 6 MB (OV-2)');
  const seconds = spec['seconds'];
  if (typeof seconds !== 'number' || seconds < MIN_SECONDS || seconds > MAX_SECONDS)
    out.push(`$.seconds: ${String(MIN_SECONDS)} to ${String(MAX_SECONDS)}`);
  if (!folder.includes('captions.en.vtt'))
    out.push('captions.en.vtt: English captions are required (OV-3)');
  if (!folder.includes('transcript.en.md'))
    out.push('transcript.en.md: an English transcript is required (OV-3)');
  out.push(...languageProblems(spec['languages'], folder));
  for (const name of folder) {
    const lang = /^(?:captions|transcript)\.([a-z]{2,3})\.(?:vtt|md)$/.exec(name)?.[1];
    if (name === 'video.json' || VIDEO_FILE.test(name) || lang) continue;
    out.push(
      `${name}: not a video file (video.json, the video, captions.<lang>.vtt, transcript.<lang>.md)`
    );
  }
  return out;
}

/** The languages other than English that the folder has a captions or transcript file for. */
function fileLangs(folder: Folder): string[] {
  const langs = folder
    .map((n) => /^(?:captions|transcript)\.([a-z]{2,3})\.(?:vtt|md)$/.exec(n)?.[1])
    .filter((l): l is string => !!l && l !== 'en');
  return [...new Set(langs)].sort();
}

/** `languages`: one entry per other language present, each with both files and its review. */
function languageProblems(value: unknown, folder: Folder): string[] {
  const present = fileLangs(folder);
  if (value === undefined)
    return present.map((l) => `$.languages.${l}: every other language needs its review status`);
  if (!isObject(value)) return ['$.languages: an object of languages'];
  const out: string[] = [];
  for (const l of present)
    if (!(l in value)) out.push(`$.languages.${l}: every other language needs its review status`);
  for (const [l, entry] of Object.entries(value)) {
    const at = `$.languages.${l}`;
    if (!/^[a-z]{2,3}$/.test(l) || l === 'en') {
      out.push(`${at}: a language code other than en`);
      continue;
    }
    if (!folder.includes(`captions.${l}.vtt`)) out.push(`${at}: captions.${l}.vtt is missing`);
    if (!folder.includes(`transcript.${l}.md`)) out.push(`${at}: transcript.${l}.md is missing`);
    if (!isObject(entry) || Object.keys(entry).some((k) => k !== 'status' && k !== 'reviewed_by')) {
      out.push(`${at}: { status, reviewed_by }`);
      continue;
    }
    if (!(STATUSES as readonly unknown[]).includes(entry['status']))
      out.push(`${at}.status: draft, in_review or published`);
    const by = entry['reviewed_by'];
    if (by !== null && (typeof by !== 'string' || !by.trim()))
      out.push(`${at}.reviewed_by: null, or the reviewer's name`);
    else if (entry['status'] === 'published' && by === null)
      out.push(`${at}.reviewed_by: a published language names its reviewer`);
  }
  return out;
}

/**
 * The languages that may be shown: English always, others once published (or every one on the
 * drafts preview).
 */
export function shownLangs(spec: Pick<VideoSpec, 'languages'>, showDrafts: boolean): string[] {
  return [
    'en',
    ...Object.entries(spec.languages ?? {})
      .filter(([, e]) => showDrafts || e.status === 'published')
      .map(([l]) => l)
      .sort()
  ];
}

/** The languages a video has captions for, English first (from the files present). */
export function captionLangs(folder: Folder): string[] {
  const langs = folder
    .map((n) => /^captions\.([a-z]{2,3})\.vtt$/.exec(n)?.[1])
    .filter((l): l is string => !!l);
  return [...new Set(langs)].sort((a, b) =>
    a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b)
  );
}

/** How the tap-to-play button describes the video: whole minutes (at least 1) and MB to 1 place. */
export function videoSize(seconds: number, bytes: number): { minutes: string; mb: string } {
  return {
    minutes: String(Math.max(1, Math.round(seconds / 60))),
    mb: (bytes / (1024 * 1024)).toFixed(1)
  };
}
