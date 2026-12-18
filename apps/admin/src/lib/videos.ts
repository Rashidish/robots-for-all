// Content → Videos (board-care spec OV-6, OV-7; OV-a2a): the orientation videos in
// content/videos/<id>/video.json, reviewed and published like guides. A decision changes only the
// file's "status" and "reviewed_by" lines (ADR-0012 condition 2); a video has no build test (it is
// watched on real phones through the test plan). The review page lists the folder's captions and
// transcripts by language and shows the English transcript to check against the tour.
import { onlyCircuitStatusChanged, withCircuitStatus } from './circuits';
import type { ContentKind, Item } from './kinds';

export const VIDEOS_FOLDER = 'content/videos';

/** Where each place's video is offered on the site, to watch it on the drafts preview. */
export const VIDEO_PLACE_PAGES: Record<string, { label: string; href: string }> = {
  lab: { label: 'the electronics lab', href: '/electronics/lab/' },
  editor: { label: 'the code editor', href: '/code/' },
  'board-care': { label: 'the Board care lesson', href: '/lessons/p2-care-01/' }
};

export const isVideoId = (id: string): boolean => /^[a-z]+(?:-[a-z]+)*$/.test(id);

export const videoPath = (id: string): string => {
  if (!isVideoId(id)) throw new Error(`"${id}" is not a video id`);
  return `${VIDEOS_FOLDER}/${id}/video.json`;
};

export interface VideoSummary extends Item {
  place: string;
  file: string;
  bytes: number;
  seconds: number;
}

export function summariseVideo(id: string, text: string): VideoSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const place = typeof spec['place'] === 'string' ? spec['place'] : '';
  return {
    id,
    title: VIDEO_PLACE_PAGES[place] ? `Video for ${VIDEO_PLACE_PAGES[place].label}` : id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // No build test: "n/a" keeps that decision off the page.
    buildTestedBy: 'n/a',
    place,
    file: typeof spec['file'] === 'string' ? spec['file'] : '',
    bytes: typeof spec['bytes'] === 'number' ? spec['bytes'] : 0,
    seconds: typeof spec['seconds'] === 'number' ? spec['seconds'] : 0
  };
}

/** "2.4 MB · 1 min 15 s" */
export function videoSizeLabel(v: Pick<VideoSummary, 'bytes' | 'seconds'>): string {
  const mb = (v.bytes / (1024 * 1024)).toFixed(1);
  const m = Math.floor(v.seconds / 60);
  const s = Math.round(v.seconds % 60);
  return `${mb} MB · ${m > 0 ? `${String(m)} min ` : ''}${String(s)} s`;
}

/** The languages a video's folder has captions and transcripts for, English first. */
export function videoLanguages(names: readonly string[]): {
  code: string;
  captions: boolean;
  transcript: boolean;
}[] {
  const langs = new Map<string, { captions: boolean; transcript: boolean }>();
  for (const n of names) {
    const m = /^(captions|transcript)\.([a-z]{2,3})\.(?:vtt|md)$/.exec(n);
    if (!m?.[1] || !m[2]) continue;
    const l = langs.get(m[2]) ?? { captions: false, transcript: false };
    if (m[1] === 'captions') l.captions = true;
    else l.transcript = true;
    langs.set(m[2], l);
  }
  return [...langs]
    .map(([code, l]) => ({ code, ...l }))
    .sort((a, b) => (a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.code.localeCompare(b.code)));
}

export const VIDEO_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'hands_screens',
    label:
      "Hands and screens only: no children's faces, no real names, no school logos without permission (OV-6)"
  },
  {
    key: 'script_matches',
    label:
      'Watched on the drafts preview: it follows the same steps and words as the first-time tour and the cheat sheet, and the screens shown are the ones the site has now (OV-4)'
  },
  {
    key: 'captions_right',
    label: 'The captions match what is said, in time, and are easy to read on a small phone (OV-3)'
  },
  {
    key: 'transcript_right',
    label: 'The transcript says everything the video says, in plain words (OV-3)'
  },
  {
    key: 'light_file',
    label:
      'Light: it plays smoothly on a cheap phone, and the size and length shown here are right (OV-2)'
  }
];

export const VIDEO: ContentKind<VideoSummary> = {
  type: 'video',
  noun: 'video',
  path: videoPath,
  list: { folder: VIDEOS_FOLDER, entries: 'dirs' },
  summarise: summariseVideo,
  withStatus: withCircuitStatus,
  onlyStatusChanged: onlyCircuitStatusChanged,
  after: (_v, decision, name) => {
    switch (decision) {
      case 'sent_for_review':
        return { status: 'in_review' };
      case 'approved':
        return { reviewedBy: name, status: 'published' };
      case 'changes_requested':
      case 'unpublished':
        return { status: 'draft', reviewedBy: null };
      case 'build_tested':
        return {};
    }
  },
  checklist: VIDEO_CHECKLIST
};
