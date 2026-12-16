import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { narrationFor, narrationProblems, PAGE_AUDIO_MAX_BYTES } from './narration';

const good = {
  voice: 'ai',
  credit: 'The owner’s own voice, made with AI',
  reviewed_by: 'A reviewer',
  text_hash: 'a'.repeat(64),
  pages: [{ audio: 'page-1.opus', starts: [0.1, 0.4, 0.4, 1.2] }]
};
const present = new Set(['page-1.opus']);

describe('narration files (CY-7)', () => {
  it('accepts a reviewed recording with a start time for each word', () => {
    expect(narrationProblems(good, present)).toEqual([]);
    expect(narrationProblems({ ...good, voice: 'recorded', reviewed_by: null }, present)).toEqual(
      []
    );
  });

  it('refuses a missing or odd audio file, times that go back, and no credit', () => {
    expect(narrationProblems(good, new Set())).toEqual(['page 1: page-1.opus is missing']);
    expect(
      narrationProblems({ ...good, pages: [{ audio: 'Page 1.wav', starts: [0] }] }, present)
    ).toEqual(['page 1: audio must be a file name ending in opus, ogg, mp3, m4a']);
    expect(
      narrationProblems({ ...good, pages: [{ audio: 'page-1.opus', starts: [1, 0.5] }] }, present)
    ).toEqual(['page 1: starts must be seconds, never going back']);
    expect(narrationProblems({ ...good, credit: ' ', voice: 'clone' }, present)).toEqual([
      'voice must be "recorded" or "ai"',
      'credit is required'
    ]);
    expect(narrationProblems({ ...good, pages: [] }, present)).toEqual([
      'pages must list at least one page'
    ]);
    expect(narrationProblems(null, present)).toEqual(['is not an object']);
  });

  it('needs the text hash (VO-5) and checks an MP3 for old phones (VO-7)', () => {
    expect(narrationProblems({ ...good, text_hash: 'abc' }, present)).toEqual([
      'text_hash must be the SHA-256 of the text it reads (voiceTextHash)'
    ]);
    const withMp3 = { ...good, pages: [{ ...good.pages[0], mp3: 'page-1.mp3' }] };
    expect(narrationProblems(withMp3, new Set(['page-1.opus', 'page-1.mp3']))).toEqual([]);
    expect(narrationProblems(withMp3, present)).toEqual(['page 1: page-1.mp3 is missing']);
    expect(
      narrationProblems({ ...good, pages: [{ ...good.pages[0], mp3: 'page-1.ogg' }] }, present)
    ).toEqual(['page 1: mp3 must be a file name ending in .mp3']);
  });

  it('has no narration for a topic without one', () => {
    expect(narrationFor('cyber', 'one-time-codes', 'en', 'Some text')).toBeNull();
  });

  it('keeps every narration in the content sound and small (about 1 MB per 5 minutes)', () => {
    const root = join(__dirname, '../../../../content');
    for (const kind of readdirSync(root)) {
      const kindDir = join(root, kind);
      if (!statSync(kindDir).isDirectory()) continue;
      for (const id of readdirSync(kindDir)) {
        const dir = join(kindDir, id, 'narration');
        let names: string[];
        try {
          names = readdirSync(dir);
        } catch {
          continue;
        }
        const files = new Set(names);
        for (const name of names.filter((n) => n.endsWith('.json'))) {
          const data = JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown;
          expect(narrationProblems(data, files), `${kind}/${id}/${name}`).toEqual([]);
        }
        for (const name of names.filter((n) => !n.endsWith('.json'))) {
          expect(statSync(join(dir, name)).size, `${kind}/${id}/${name}`).toBeLessThanOrEqual(
            PAGE_AUDIO_MAX_BYTES
          );
        }
      }
    }
  });
});
