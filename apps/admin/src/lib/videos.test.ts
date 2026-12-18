import { describe, expect, it } from 'vitest';
import {
  isVideoId,
  summariseVideo,
  VIDEO,
  VIDEO_CHECKLIST,
  videoLanguages,
  videoPath,
  videoSizeLabel
} from './videos';
import { possibleDecisions } from './kinds';
import { mergeIfReady } from './merge';
import type { GitHub } from './github';

const text = `{
  "id": "lab-tour",
  "status": "in_review",
  "reviewed_by": null,
  "place": "lab",
  "file": "video.webm",
  "bytes": 2621440,
  "seconds": 75
}
`;

describe('orientation videos in the back office (board care OV-a2a)', () => {
  it('finds a video by its folder', () => {
    expect(isVideoId('lab-tour')).toBe(true);
    expect(isVideoId('Lab_tour')).toBe(false);
    expect(videoPath('lab-tour')).toBe('content/videos/lab-tour/video.json');
    expect(() => videoPath('../x')).toThrow();
    expect(VIDEO.list).toEqual({ folder: 'content/videos', entries: 'dirs' });
  });

  it('summarises a video: where it shows, its size and length', () => {
    const v = summariseVideo('lab-tour', text);
    expect(v).toMatchObject({
      id: 'lab-tour',
      title: 'Video for the electronics lab',
      status: 'in_review',
      reviewedBy: null,
      buildTestedBy: 'n/a',
      place: 'lab',
      file: 'video.webm'
    });
    expect(videoSizeLabel(v)).toBe('2.5 MB · 1 min 15 s');
    expect(videoSizeLabel({ bytes: 1048576, seconds: 45 })).toBe('1.0 MB · 45 s');
  });

  it('lists captions and transcripts by language, English first', () => {
    expect(
      videoLanguages([
        'video.json',
        'video.webm',
        'captions.zu.vtt',
        'captions.en.vtt',
        'transcript.en.md'
      ])
    ).toEqual([
      { code: 'en', captions: true, transcript: true },
      { code: 'zu', captions: true, transcript: false }
    ]);
  });

  it('approving publishes it with the reviewer; only the status lines change', () => {
    const after = VIDEO.after(summariseVideo('lab-tour', text), 'approved', 'R. Reviewer');
    const out = VIDEO.withStatus(text, after);
    expect(JSON.parse(out)).toMatchObject({ status: 'published', reviewed_by: 'R. Reviewer' });
    expect(VIDEO.onlyStatusChanged(text, out)).toBe(true);
    expect(VIDEO.onlyStatusChanged(text, out.replace('"lab"', '"editor"'))).toBe(false);
    expect(possibleDecisions(summariseVideo('lab-tour', text))).not.toContain('build_tested');
    expect(VIDEO_CHECKLIST.map((c) => c.key)).toEqual([
      'hands_screens',
      'script_matches',
      'captions_right',
      'transcript_right',
      'light_file'
    ]);
  });

  it('the back office merges a status-only change to a video (ADR-0012)', async () => {
    const head = VIDEO.withStatus(text, { status: 'published', reviewedBy: 'Reviewer 3' });
    const merged: string[] = [];
    const APP = 'robots-for-all-back-office[bot]';
    const gh = {
      getPull: async () => ({
        number: 14,
        html_url: 'https://github.com/Rashidish/robots-for-all/pull/14',
        title: 'Video (lab-tour): approved',
        state: 'open',
        user: { login: APP },
        head: { ref: 'admin/video-lab-tour-20261218-150000', sha: 'head-sha' },
        base: { ref: 'main' }
      }),
      pullFiles: async () => [
        { filename: 'content/videos/lab-tour/video.json', status: 'modified' }
      ],
      readFile: async (_p: string, ref: string) => ({
        text: ref === 'main' ? text : head,
        sha: ref
      }),
      checks: async () => 'passed',
      merge: async (_n: number, sha: string) => void merged.push(sha)
    } as unknown as GitHub;
    const r = await mergeIfReady(gh, 14, { appLogin: APP, decided: async () => true });
    expect(r.ok).toBe(true);
    expect(merged).toEqual(['head-sha']);
  });
});
