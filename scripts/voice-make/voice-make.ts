// Voice VO-a2a (docs/specs/voice.md VO-3, VO-5, VO-6): make a topic's Read to me files on our own
// machine. Never run in CI or on the site: the voice (Kokoro by default) runs here, and the text
// goes to no outside service.
//
//   npm run voice-make -- --kind cyber --id one-time-codes --lang en --voice af_heart \
//     --credit "Kokoro voice af_heart, made by Robots For All" --pronunciations words.json
//
// It reads the topic's text (index.md, or index.<lang>.md), cuts it into the player's pages,
// applies the pronunciation list exported from the back office (VO-6) to what the voice is given,
// asks the voice for each page, turns the voice's WAV into Opus and MP3 with ffmpeg and writes
// content/<kind>/<id>/narration/<lang>.json with the word timings and the text's hash. The file
// says `reviewed_by: null`, so it stays off the site until a person listens to it all (VO-5).
//
// The voice is any command (--engine, default the Kokoro helper beside this file) that reads
// {"text","voice","lang","wav"} as JSON on stdin, writes the WAV to "wav" and prints
// {"words":[{"text","start"}]} on stdout.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { voiceText } from '../../apps/web/src/voice/text.ts';
import { pageStarts, pagesOf, spokenWords, type Pronunciation, type Timed } from './plan.ts';

/** Topic kinds whose Read to me reads the body as it is (lessons come with VO-a2b). */
export const KINDS = ['cyber', 'machines', 'electronics'] as const;
/** The player's limit per page audio file (read/narration.ts PAGE_AUDIO_MAX_BYTES). */
const PAGE_MAX = 600 * 1024;

/** The body of a Markdown file: everything after its front matter. */
export function bodyOf(markdown: string): string {
  const text = markdown.replace(/\r\n/g, '\n');
  const m = /^---\n[\s\S]*?\n---\n?/.exec(text);
  return m ? text.slice(m[0].length) : text;
}

/** The hash a narration file carries (voice/hash.ts voiceTextHash). */
export const textHash = (text: string): string =>
  createHash('sha256').update(voiceText(text), 'utf8').digest('hex');

/** The pronunciation list as the back office exports it: [{word, say_as}], checked. */
export function readPronunciations(data: unknown): Pronunciation[] {
  if (!Array.isArray(data)) throw new Error('the pronunciation list must be a JSON list');
  return data.map((p, i) => {
    const e = p as Partial<Pronunciation>;
    if (typeof e?.word !== 'string' || typeof e?.say_as !== 'string') {
      throw new Error(`pronunciation ${i + 1} needs "word" and "say_as"`);
    }
    return { word: e.word, say_as: e.say_as };
  });
}

function run(cmd: string, args: string[], input?: string): string {
  const r = spawnSync(cmd, args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`${cmd} failed: ${(r.stderr || r.error?.message || '').trim().slice(-800)}`);
  }
  return r.stdout;
}

export interface MakeOptions {
  root: string;
  kind: string;
  id: string;
  lang: string;
  voice: string;
  credit: string;
  pronunciations: Pronunciation[];
  /** The voice command and its arguments. */
  engine: string[];
}

/** Make the files; returns the narration file's path. */
export function make(o: MakeOptions): string {
  if (!(KINDS as readonly string[]).includes(o.kind)) {
    throw new Error(`--kind must be one of ${KINDS.join(', ')}`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.id)) throw new Error('--id is not a topic id');
  if (!/^[a-z]{2,3}$/.test(o.lang)) throw new Error('--lang is a language code, e.g. en');
  if (!o.credit.trim()) throw new Error('--credit is required (it shows under the player)');
  const folder = join(o.root, 'content', o.kind, o.id);
  const source = join(folder, o.lang === 'en' ? 'index.md' : `index.${o.lang}.md`);
  if (!existsSync(source)) throw new Error(`${source} does not exist`);
  const text = bodyOf(readFileSync(source, 'utf8'));
  const pages = pagesOf(text);
  if (pages.length === 0) throw new Error(`${source} has no words to read`);

  const out = join(folder, 'narration');
  const work = mkdtempSync(join(tmpdir(), 'voice-make-'));
  try {
    const made = pages.map((page, i) => {
      const n = i + 1;
      const spoken = spokenWords(page.words, o.pronunciations);
      const wav = join(work, `page-${n}.wav`);
      const said = spoken
        .map((s) => s.text)
        .filter(Boolean)
        .join(' ');
      const [cmd = '', ...args] = o.engine;
      const reply = JSON.parse(
        run(cmd, args, JSON.stringify({ text: said, voice: o.voice, lang: o.lang, wav }))
      ) as { words?: Timed[] };
      if (!existsSync(wav)) throw new Error(`the voice wrote no audio for page ${n}`);
      const words = Array.isArray(reply.words) ? reply.words : [];
      const starts = pageStarts(spoken, words, page.words.length).map(
        (t) => Math.round(t * 100) / 100
      );
      const audio = `page-${n}.opus`;
      const mp3 = `page-${n}.mp3`;
      mkdirSync(out, { recursive: true });
      const quiet = ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1'];
      run('ffmpeg', [...quiet, '-c:a', 'libopus', '-b:a', '24k', join(out, audio)]);
      run('ffmpeg', [...quiet, '-c:a', 'libmp3lame', '-b:a', '48k', join(out, mp3)]);
      for (const f of [audio, mp3]) {
        const size = statSync(join(out, f)).size;
        if (size > PAGE_MAX) {
          throw new Error(`${f} is ${Math.round(size / 1024)} KB; a page may be at most 600 KB`);
        }
      }
      return { audio, mp3, starts };
    });
    const file = join(out, `${o.lang}.json`);
    const narration = {
      voice: 'ai',
      credit: o.credit.trim(),
      reviewed_by: null,
      text_hash: textHash(text),
      pages: made
    };
    writeFileSync(file, `${JSON.stringify(narration, null, 2)}\n`);
    return file;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      kind: { type: 'string' },
      id: { type: 'string' },
      lang: { type: 'string', default: 'en' },
      voice: { type: 'string' },
      credit: { type: 'string' },
      pronunciations: { type: 'string' },
      engine: { type: 'string' }
    }
  });
  try {
    if (!values.voice) throw new Error('--voice is required (a voice from the register)');
    const list = values.pronunciations
      ? readPronunciations(JSON.parse(readFileSync(values.pronunciations, 'utf8')))
      : [];
    const engine = values.engine
      ? values.engine.split(/\s+/).filter(Boolean)
      : ['python3', join(import.meta.dirname, 'kokoro_say.py')];
    const file = make({
      root: join(import.meta.dirname, '..', '..'),
      kind: values.kind ?? '',
      id: values.id ?? '',
      lang: values.lang ?? 'en',
      voice: values.voice,
      credit: values.credit ?? '',
      pronunciations: list,
      engine
    });
    console.log(`Made ${file}. Listen to every page, then approve it in the back office (VO-5).`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
