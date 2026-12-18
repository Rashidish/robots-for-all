// Orientation videos at build time (board-care spec OV-1 to OV-6): each folder in
// content/videos checked (check.ts), its video and captions emitted as files on our own domain,
// its transcript read as text. The live site shows published videos only; the drafts preview
// shows them all. A withdrawn video is left out of the live site (back office, OV-a2a).
import { isOff } from '../withdrawn';
import {
  captionLangs,
  type Place,
  shownLangs,
  type VideoSpec,
  videoProblems,
  videoSize
} from './check';

const ROOT = '../../../../content/videos/';
const specs = import.meta.glob<unknown>('../../../../content/videos/*/video.json', {
  eager: true,
  import: 'default'
});
const urls = import.meta.glob<string>('../../../../content/videos/*/*.{webm,mp4,vtt}', {
  eager: true,
  query: '?url',
  import: 'default'
});
const transcripts = import.meta.glob<string>('../../../../content/videos/*/transcript.*.md', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const everyFile = Object.keys(import.meta.glob('../../../../content/videos/*/*'));

/** The files in each video's folder, by folder name. */
function folders(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const path of everyFile) {
    const [id, name] = path.slice(ROOT.length).split('/');
    if (!id || !name) continue;
    out.set(id, [...(out.get(id) ?? []), name]);
  }
  return out;
}

/** Every problem in content/videos, as "content/videos/<id>: <path>: <message>". */
export function videosProblems(): string[] {
  return [...folders()].flatMap(([id, folder]) =>
    videoProblems(id, specs[`${ROOT}${id}/video.json`], folder).map(
      (p) => `content/videos/${id}: ${p}`
    )
  );
}

export interface PageVideo {
  id: string;
  src: string;
  type: string;
  minutes: string;
  mb: string;
  captions: { lang: string; src: string }[];
  /** The transcript's paragraphs in the page's language, or English. */
  transcript: string[];
  transcriptLang: string;
}

/**
 * The video for a place, if one may be shown: published and not withdrawn, or any on the drafts
 * preview.
 */
export function videoFor(
  place: Place,
  lang: string,
  showDrafts: boolean,
  withdrawn: (id: string) => boolean = (id) => isOff('video', id)
): PageVideo | null {
  for (const [id, folder] of folders()) {
    const spec = specs[`${ROOT}${id}/video.json`] as VideoSpec | undefined;
    if (!spec || spec.place !== place) continue;
    if (!showDrafts && (spec.status !== 'published' || withdrawn(id))) continue;
    const src = urls[`${ROOT}${id}/${spec.file}`];
    if (!src) continue;
    // Other languages only once someone who reads them has approved them (OV-a2b).
    const allowed = shownLangs(spec, showDrafts);
    const langs = captionLangs(folder).filter((l) => allowed.includes(l));
    const textLang =
      allowed.includes(lang) && transcripts[`${ROOT}${id}/transcript.${lang}.md`] ? lang : 'en';
    const text = transcripts[`${ROOT}${id}/transcript.${textLang}.md`] ?? '';
    return {
      id,
      src,
      type: spec.file.endsWith('.mp4') ? 'video/mp4' : 'video/webm',
      ...videoSize(spec.seconds, spec.bytes),
      captions: langs.flatMap((l) => {
        const c = urls[`${ROOT}${id}/captions.${l}.vtt`];
        return c ? [{ lang: l, src: c }] : [];
      }),
      transcript: text
        .split(/\n\s*\n/)
        .map((p) => p.replace(/\s+/g, ' ').trim())
        .filter(Boolean),
      transcriptLang: textLang
    };
  }
  return null;
}
