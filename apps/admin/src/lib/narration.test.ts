import { describe, expect, it } from 'vitest';
import {
  approved,
  bytesToBase64,
  narrationBranch,
  narrationRef,
  refFor,
  uploadProblems
} from './narration';

const file = {
  voice: 'ai',
  credit: 'Kokoro voice af_heart, made by Robots For All',
  reviewed_by: null,
  text_hash: 'a'.repeat(64),
  pages: [
    { audio: 'page-1.opus', mp3: 'page-1.mp3', starts: [0, 0.4, 0.9] },
    { audio: 'page-2.opus', starts: [0, 0.5] }
  ]
};

describe('Read to me files in the back office (voice VO-a2b2)', () => {
  it('knows where a narration file lives', () => {
    expect(narrationRef('content/cyber/one-time-codes/narration/en.json')).toEqual({
      kind: 'cyber',
      id: 'one-time-codes',
      lang: 'en',
      folder: 'content/cyber/one-time-codes/narration',
      path: 'content/cyber/one-time-codes/narration/en.json'
    });
    expect(narrationRef('content/worlds/x/narration/en.json')).toBeNull();
    expect(narrationRef('content/cyber/../narration/en.json')).toBeNull();
    expect(refFor('lessons', 'p1-crank-01', 'zu')).toMatchObject({ kind: 'lessons', lang: 'zu' });
    // Try at home pages (VO-d2a): recordings beside the parent page, not the lesson's.
    expect(refFor('home', 'p1-crank-01', 'en')).toMatchObject({
      kind: 'home',
      folder: 'content/home/p1-crank-01/narration'
    });
    // Teacher course modules (VO-d4): one folder deeper, in content/courses/modules.
    expect(refFor('courses', 'ai-what-it-is', 'en')).toMatchObject({
      kind: 'courses',
      id: 'ai-what-it-is',
      folder: 'content/courses/modules/ai-what-it-is/narration',
      path: 'content/courses/modules/ai-what-it-is/narration/en.json'
    });
    expect(narrationRef('content/courses/ai-what-it-is/narration/en.json')).toBeNull();
    expect(refFor('worlds', 'x', 'en')).toEqual({ error: 'Choose a kind.' });
    expect(refFor('cyber', 'Bad Id', 'en')).toHaveProperty('error');
  });

  it('takes an upload only when it is unreviewed and the recordings match', () => {
    const files = [
      { name: 'page-1.opus', size: 100_000 },
      { name: 'page-1.mp3', size: 200_000 },
      { name: 'page-2.opus', size: 90_000 }
    ];
    expect(uploadProblems(file, files)).toEqual([]);
    expect(uploadProblems({ ...file, reviewed_by: 'Me' }, files)[0]).toContain('reviewed_by');
    expect(uploadProblems(file, files.slice(1))).toEqual(['page-1.opus is missing.']);
    expect(uploadProblems(file, [...files, { name: 'extra.opus', size: 1 }])).toEqual([
      'extra.opus is not named in the narration file.'
    ]);
    expect(
      uploadProblems(file, [{ name: 'page-1.opus', size: 700 * 1024 }, ...files.slice(1)])
    ).toEqual(['page-1.opus is 700 KB; a page may be at most 600 KB.']);
    expect(uploadProblems({ ...file, pages: [{ audio: 'a.wav', starts: [1, 0] }] }, [])).toEqual([
      'Page 1: audio must be a file name such as page-1.opus.',
      'Page 1: starts must be seconds, never going back.'
    ]);
    expect(uploadProblems([], [])).toEqual(['It is not a narration file.']);
  });

  it('approving changes only reviewed_by', () => {
    const after = JSON.parse(approved(JSON.stringify(file), 'Thandi M.')) as typeof file & {
      reviewed_by: string;
    };
    expect(after).toEqual({ ...file, reviewed_by: 'Thandi M.' });
  });

  it('writes bytes as base64 and names the branch', () => {
    expect(bytesToBase64(new Uint8Array([104, 105]))).toBe('aGk=');
    const big = new Uint8Array(100_000).fill(65);
    expect(atob(bytesToBase64(big))).toHaveLength(100_000);
    const ref = narrationRef('content/lessons/p1-crank-01/narration/en.json');
    expect(ref && narrationBranch(ref, 'add', new Date('2026-12-16T10:20:30Z'))).toBe(
      'admin/narration-add-lessons-p1-crank-01-en-20261216-102030'
    );
  });
});
