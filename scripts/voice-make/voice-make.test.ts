import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { narrationProblems } from '../../apps/web/src/read/narration.ts';
import { phraseProblems } from '../../apps/web/src/voice/phrases.ts';
import { voiceTextHash } from '../../apps/web/src/voice/hash.ts';
import { lessonVoiceText } from '../../apps/web/src/voice/lesson.ts';
import { homeVoiceText } from '../../apps/web/src/voice/home.ts';
import {
  bodyOf,
  frontValue,
  homeText,
  make,
  makeWeekly,
  weeklyClipName,
  readPronunciations,
  safetyNotes
} from './voice-make.ts';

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

  it("reads a lesson's safety notes, in English and in a translation", () => {
    const lesson = (lines: string) => `---\nid: x\n${lines}\nstatus: draft\n---\n## Predict\n`;
    expect(
      safetyNotes(
        lesson(
          'safety:\n  adult_help: true\n  notes:\n    - Cut away from you\n    - "Ask: is it safe?"'
        ),
        true
      )
    ).toEqual(['Cut away from you', 'Ask: is it safe?']);
    expect(safetyNotes(lesson("safety_notes:\n  - 'It''s sharp'\n  - Sika kude"), false)).toEqual([
      "It's sharp",
      'Sika kude'
    ]);
    expect(safetyNotes(lesson('safety:\n  adult_help: false'), true)).toEqual([]);
    // Every lesson in the repository gives at least one note (the lesson format asks for one).
    const lessons = join(import.meta.dirname, '..', '..', 'content', 'lessons');
    for (const id of readdirSync(lessons)) {
      for (const name of readdirSync(join(lessons, id)).filter((n) =>
        /^index(\.[a-z]+)?\.md$/.test(n)
      )) {
        const notes = safetyNotes(
          readFileSync(join(lessons, id, name), 'utf8'),
          name === 'index.md'
        );
        expect(notes.length, `${id}/${name}`).toBeGreaterThan(0);
        for (const note of notes) expect(note, `${id}/${name}`).not.toMatch(/^["']|\s#/);
      }
    }
  });

  it.skipIf(!hasFfmpeg)("reads a lesson's safety notes first, as the lesson page does", () => {
    root = mkdtempSync(join(tmpdir(), 'voice-make-test-'));
    const folder = join(root, 'content', 'lessons', 'p1-demo-01');
    mkdirSync(folder, { recursive: true });
    const body = '\n## Predict\n\nWhat will it do?\n';
    writeFileSync(
      join(folder, 'index.md'),
      `---\nid: p1-demo-01\nsafety:\n  adult_help: true\n  notes:\n    - Cut away from you\n---\n${body}`
    );
    const engine = join(root, 'voice.cjs');
    writeFileSync(engine, STAND_IN);
    process.env.SAID = join(root, 'said.txt');
    const file = make({
      root,
      kind: 'lessons',
      id: 'p1-demo-01',
      lang: 'en',
      voice: 'stand-in',
      credit: 'A stand-in voice',
      pronunciations: [],
      engine: ['node', engine]
    });
    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      text_hash: string;
      pages: { starts: number[] }[];
    };
    expect(data.text_hash).toBe(voiceTextHash(lessonVoiceText(['Cut away from you'], body)));
    expect(data.pages.map((p) => p.starts.length)).toEqual([4, 5]);
  });

  it("reads a Try at home page's question, then its section, from the lesson (VO-d2a)", () => {
    const en =
      '---\nid: p1-demo-01\nhome_question: "What made it nod?"\n---\n\n## Predict\n\nGuess.\n\n## Try at home\n\nUse a lid.\n';
    expect(frontValue(en, 'home_question')).toBe('What made it nod?');
    expect(homeText(en, en)).toBe(
      homeVoiceText('What made it nod?', '## Try at home\n\nUse a lid.')
    );
    // A translation's heading is translated: the section is found by position.
    const zu =
      "---\nhome_question: 'Yini?'\n---\n\n## Qagela\n\nQagela.\n\n## Zama ekhaya\n\nSebenzisa isivalo.\n";
    expect(homeText(zu, en)).toBe(homeVoiceText('Yini?', '## Zama ekhaya\n\nSebenzisa isivalo.'));
    expect(() => homeText('---\nid: x\n---\n\n## Predict\n', en)).toThrow(/home_question/);
  });

  it.skipIf(!hasFfmpeg)('writes a Try at home recording beside the parent page (VO-d2a)', () => {
    root = mkdtempSync(join(tmpdir(), 'voice-make-test-'));
    const folder = join(root, 'content', 'lessons', 'p1-demo-01');
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, 'index.md'),
      '---\nid: p1-demo-01\nhome_question: "What made it nod?"\n---\n\n## Predict\n\nGuess.\n\n## Try at home\n\nUse a lid.\n'
    );
    const engine = join(root, 'voice.cjs');
    writeFileSync(engine, STAND_IN);
    process.env.SAID = join(root, 'said.txt');
    const file = make({
      root,
      kind: 'home',
      id: 'p1-demo-01',
      lang: 'en',
      voice: 'stand-in',
      credit: 'A stand-in voice',
      pronunciations: [],
      engine: ['node', engine]
    });
    expect(file).toBe(join(root, 'content', 'home', 'p1-demo-01', 'narration', 'en.json'));
    const data = JSON.parse(readFileSync(file, 'utf8')) as { text_hash: string; pages: unknown[] };
    expect(data.text_hash).toBe(
      voiceTextHash(homeVoiceText('What made it nod?', '## Try at home\n\nUse a lid.'))
    );
    expect(data.pages).toHaveLength(2);
  });

  it.skipIf(!hasFfmpeg)('writes a course module recording in its module folder (VO-d4)', () => {
    root = mkdtempSync(join(tmpdir(), 'voice-make-test-'));
    const folder = join(root, 'content', 'courses', 'modules', 'demo-module');
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, 'index.md'),
      '---\nid: demo-module\n---\n\n## Example\n\nWatch.\n\n## Your turn\n\nTry it.\n'
    );
    const engine = join(root, 'voice.cjs');
    writeFileSync(engine, STAND_IN);
    process.env.SAID = join(root, 'said.txt');
    const file = make({
      root,
      kind: 'courses',
      id: 'demo-module',
      lang: 'en',
      voice: 'stand-in',
      credit: 'A stand-in voice',
      pronunciations: [],
      engine: ['node', engine]
    });
    expect(file).toBe(join(folder, 'narration', 'en.json'));
    const data = JSON.parse(readFileSync(file, 'utf8')) as { pages: unknown[] };
    expect(data.pages).toHaveLength(2);
  });

  it('names a weekly clip by week and band (VO-d2b)', () => {
    expect(weeklyClipName('2027-W03', 'R-2')).toBe('2027-w03-r-2');
  });

  it.skipIf(!hasFfmpeg)('makes a voice note for each reviewed weekly question (VO-d2b)', () => {
    root = mkdtempSync(join(tmpdir(), 'voice-make-test-'));
    mkdirSync(join(root, 'content', 'home'), { recursive: true });
    const q = (week: string, en: string, reviewed: string | null) => ({
      week,
      band: '3-4',
      question: { en },
      lesson: 'p1-demo-01',
      ai_generated: true,
      reviewed_by: reviewed
    });
    writeFileSync(
      join(root, 'content', 'home', 'questions.json'),
      JSON.stringify({
        questions: [
          q('2027-W03', 'What did you build?', 'A reviewer'),
          q('2027-W04', 'Not yet.', null)
        ]
      })
    );
    const engine = join(root, 'voice.cjs');
    writeFileSync(engine, STAND_IN);
    process.env.SAID = join(root, 'said.txt');
    const file = makeWeekly({
      root,
      lang: 'en',
      voice: 'stand-in',
      credit: 'A stand-in voice',
      pronunciations: [],
      engine: ['node', engine]
    });
    const list = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    const folder = join(root, 'content', 'home', 'voice');
    // A phrase list the site's own check accepts; only the reviewed question is made.
    expect(phraseProblems(list, new Set(readdirSync(folder)))).toEqual([]);
    expect(list).toMatchObject({
      reviewed_by: null,
      clips: [{ text: 'What did you build?', audio: '2027-w03-3-4.opus', mp3: '2027-w03-3-4.mp3' }]
    });
  });

  it('refuses a kind it does not read', () => {
    expect(() =>
      make({
        root: tmpdir(),
        kind: 'worlds',
        id: 'bump-maze',
        lang: 'en',
        voice: 'v',
        credit: 'c',
        pronunciations: [],
        engine: ['true']
      })
    ).toThrow('--kind');
  });
});
