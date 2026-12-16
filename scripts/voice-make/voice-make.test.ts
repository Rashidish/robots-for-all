import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { narrationProblems } from '../../apps/web/src/read/narration.ts';
import { voiceTextHash } from '../../apps/web/src/voice/hash.ts';
import { bodyOf, make, readPronunciations } from './voice-make.ts';

// The script needs ffmpeg with Opus and MP3, as the machine that makes files has (VO-3).
const ffmpeg = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
const hasFfmpeg =
  ffmpeg.status === 0 && ffmpeg.stdout.includes('libopus') && ffmpeg.stdout.includes('libmp3lame');

// A stand-in voice: half a second of silence per word, and each word's start.
const STAND_IN = `
const fs = require('node:fs');
const job = JSON.parse(fs.readFileSync(0, 'utf8'));
fs.appendFileSync(process.env.SAID, job.text + '\\n');
const words = job.text.split(/\\s+/).filter(Boolean);
const rate = 8000, n = Math.max(1, words.length) * rate / 2;
const b = Buffer.alloc(44 + n * 2);
b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32);
b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
fs.writeFileSync(job.wav, b);
process.stdout.write(JSON.stringify({ words: words.map((text, i) => ({ text, start: i / 2 })) }));
`;

let root = '';
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe('voice-make (voice VO-a2a)', () => {
  it('takes the body after the front matter', () => {
    expect(bodyOf('---\nid: a\n---\nHello\n')).toBe('Hello\n');
    expect(bodyOf('No front matter')).toBe('No front matter');
  });

  it('checks the pronunciation list', () => {
    expect(readPronunciations([{ word: 'micro:bit', say_as: 'micro bit' }])).toHaveLength(1);
    expect(() => readPronunciations({})).toThrow('JSON list');
    expect(() => readPronunciations([{ word: 'x' }])).toThrow('pronunciation 1');
  });

  it.skipIf(!hasFfmpeg)(
    'writes a narration file the site accepts, off the site until reviewed',
    () => {
      root = mkdtempSync(join(tmpdir(), 'voice-make-test-'));
      const folder = join(root, 'content', 'cyber', 'demo');
      mkdirSync(folder, { recursive: true });
      const body = '\nA **micro:bit** says hi.\n\n## Red flags\n\n- Never share a code.\n';
      writeFileSync(join(folder, 'index.md'), `---\nid: demo\n---\n${body}`);
      const engine = join(root, 'voice.cjs');
      writeFileSync(engine, STAND_IN);
      const said = join(root, 'said.txt');
      process.env.SAID = said;

      const file = make({
        root,
        kind: 'cyber',
        id: 'demo',
        lang: 'en',
        voice: 'stand-in',
        credit: 'A stand-in voice',
        pronunciations: [{ word: 'micro:bit', say_as: 'micro bit' }],
        engine: ['node', engine]
      });

      const data = JSON.parse(readFileSync(file, 'utf8')) as {
        reviewed_by: unknown;
        voice: string;
        text_hash: string;
        pages: { audio: string; mp3: string; starts: number[] }[];
      };
      const present = new Set(
        data.pages
          .flatMap((p) => [p.audio, p.mp3])
          .filter((f) => existsSync(join(folder, 'narration', f)))
      );
      expect(narrationProblems(data, present)).toEqual([]);
      expect(data.voice).toBe('ai');
      expect(data.reviewed_by).toBeNull();
      // The same hash the site works out for the topic's body, so it plays once reviewed.
      expect(data.text_hash).toBe(voiceTextHash(body));
      // The voice was given the list's spelling; the page keeps its own words and their times.
      expect(readFileSync(said, 'utf8')).toBe(
        'A micro bit says hi.\nRed flags Never share a code.\n'
      );
      expect(data.pages.map((p) => p.starts)).toEqual([
        [0, 0.5, 1.5, 2],
        [0, 0.5, 1, 1.5, 2, 2.5]
      ]);
    }
  );

  it('refuses a kind it does not read yet', () => {
    expect(() =>
      make({
        root: tmpdir(),
        kind: 'lessons',
        id: 'p1-crank-01',
        lang: 'en',
        voice: 'v',
        credit: 'c',
        pronunciations: [],
        engine: ['true']
      })
    ).toThrow('--kind');
  });
});
