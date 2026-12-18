// A video's captions and transcript in another language (board-care spec OV-3, OV-7; OV-a2b):
// content/videos/<id>/captions.<lang>.vtt and transcript.<lang>.md, reviewed as one item,
// "<video>/<language>", by a reviewer who reads that language (migration 0276). Its status lives in
// video.json's "languages" entry, so a decision changes only that entry's "status" and
// "reviewed_by" lines (ADR-0012 condition 2); the site offers the language once it is published.
import { onlyCircuitStatusChanged } from './circuits';
import { LANGUAGE_CHECKLIST } from './language-review';
import type { ContentKind, Item, StatusChange } from './kinds';
import { isVideoId, summariseVideo, videoPath, VIDEOS_FOLDER } from './videos';

export const VIDEO_LANGUAGE_ID = /^([a-z]+(?:-[a-z]+)*)\/([a-z]{2,3})$/;

export function splitVideoLanguageId(id: string): { video: string; lang: string } {
  const m = VIDEO_LANGUAGE_ID.exec(id);
  if (!m?.[1] || !m[2] || m[2] === 'en' || !isVideoId(m[1]))
    throw new Error(`"${id}" is not a video language.`);
  return { video: m[1], lang: m[2] };
}

export const VIDEO_LANGUAGE_CHECKLIST: { key: string; label: string }[] = [
  ...LANGUAGE_CHECKLIST.filter((c) => c.key !== 'no_english_left'),
  {
    key: 'captions_timed',
    label: 'Played on the drafts preview: each caption shows while its words are said'
  },
  {
    key: 'transcript_matches',
    label: 'The transcript says everything the captions say, in the same order'
  }
];

type Entry = { status?: unknown; reviewed_by?: unknown };

const entryOf = (text: string, lang: string): Entry | undefined =>
  ((JSON.parse(text) as { languages?: Record<string, Entry> }).languages ?? {})[lang];

/** The lines of a language's entry in video.json: from `"<lang>": {` to its closing brace. */
function entryLines(lines: string[], lang: string): [number, number] {
  const start = lines.findIndex((l) => new RegExp(`^\\s*"${lang}":\\s*\\{\\s*$`).test(l));
  if (start < 0) throw new Error(`video.json has no "${lang}" entry on its own lines`);
  const end = lines.findIndex((l, i) => i > start && /^\s*\},?\s*$/.test(l));
  if (end < 0) throw new Error(`video.json's "${lang}" entry is not closed`);
  return [start, end];
}

/** video.json with one language's status lines changed, every other line kept as it was. */
export function withLanguageStatus(text: string, lang: string, change: StatusChange): string {
  const lines = text.split('\n');
  const [start, end] = entryLines(lines, lang);
  const set = (key: string, value: string | null) => {
    const i = lines.findIndex(
      (l, n) => n > start && n < end && l.trimStart().startsWith(`"${key}":`)
    );
    if (i < 0) throw new Error(`video.json's "${lang}" entry has no "${key}" line`);
    const line = lines[i] ?? '';
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    lines[i] =
      `${indent}"${key}": ${JSON.stringify(value)}${line.trimEnd().endsWith(',') ? ',' : ''}`;
  };
  if (change.status !== undefined) set('status', change.status);
  if (change.reviewedBy !== undefined) set('reviewed_by', change.reviewedBy?.trim() ?? null);
  const out = lines.join('\n');
  JSON.parse(out);
  return out;
}

export function makeVideoLanguageKind(lang: string): ContentKind<Item> {
  return {
    type: 'video_language',
    noun: 'video language',
    path: (id) => videoPath(splitVideoLanguageId(id).video),
    list: { folder: VIDEOS_FOLDER, entries: 'dirs' },
    summarise: (id, text) => {
      const { video } = splitVideoLanguageId(id);
      const e = entryOf(text, lang);
      if (!e) throw new Error(`This video has no ${lang} captions and transcript yet.`);
      const status = e.status;
      const by = e.reviewed_by;
      return {
        id,
        title: `${summariseVideo(video, text).title} in ${lang}`,
        status: status === 'in_review' || status === 'published' ? status : 'draft',
        reviewedBy: typeof by === 'string' && by.trim() ? by : null,
        // No build test: "n/a" keeps that decision off the page.
        buildTestedBy: 'n/a'
      };
    },
    withStatus: (text, change) => withLanguageStatus(text, lang, change),
    onlyStatusChanged: onlyCircuitStatusChanged,
    after: (_i, decision, name) => {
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
    checklist: VIDEO_LANGUAGE_CHECKLIST
  };
}

/** The most a captions or transcript file may hold (a 2-minute video's words are far less). */
export const MAX_WORDS_BYTES = 64 * 1024;

/** What is wrong with an uploaded captions file and transcript, in plain words (empty when fine). */
export function uploadProblems(captions: string, transcript: string): string[] {
  const out: string[] = [];
  if (!captions.trim()) out.push('Choose the captions file (.vtt).');
  else if (!/^\uFEFF?WEBVTT(?:[ \t].*)?\r?\n/.test(captions))
    out.push('The captions file must be WebVTT: its first line is WEBVTT.');
  else if (!captions.includes(' --> '))
    out.push('The captions file has no timed captions (00:00.000 --> …).');
  if (!transcript.trim()) out.push('Choose the transcript file (.md).');
  if (new TextEncoder().encode(captions).length > MAX_WORDS_BYTES)
    out.push('The captions file is too big (at most 64 KB).');
  if (new TextEncoder().encode(transcript).length > MAX_WORDS_BYTES)
    out.push('The transcript is too big (at most 64 KB).');
  if (/<script|<iframe|javascript:/i.test(captions + transcript))
    out.push('The files may hold words only: no scripts or links to code.');
  return out;
}

/**
 * video.json with a language added (or replaced) as a draft waiting for review: new words always
 * go back to draft, whoever approved the old ones.
 */
export function withLanguageDraft(text: string, lang: string): string {
  if (!/^[a-z]{2,3}$/.test(lang) || lang === 'en') throw new Error(`"${lang}" is not a language.`);
  const spec = JSON.parse(text) as Record<string, unknown>;
  const languages = { ...((spec['languages'] as Record<string, unknown> | undefined) ?? {}) };
  languages[lang] = { status: 'draft', reviewed_by: null };
  const sorted = Object.fromEntries(
    Object.entries(languages).sort(([a], [b]) => a.localeCompare(b))
  );
  return `${JSON.stringify({ ...spec, languages: sorted }, null, 2)}\n`;
}
