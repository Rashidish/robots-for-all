// Voice VO-a2 (docs/specs/voice.md VO-3, VO-5, VO-6): make a topic's or a lesson's Read to me
// files on our own machine. Never run in CI or on the site: the voice (Kokoro by default) runs
// here, and the text goes to no outside service.
//
//   npm run voice-make -- --kind cyber --id one-time-codes --lang en --voice af_heart \
//     --credit "Kokoro voice af_heart, made by Robots For All" --pronunciations words.json
//
// `--kind weekly` (no --id) makes the weekly questions' voice notes for parents (VO-d2b).
//
// It reads the text (index.md, or index.<lang>.md; a lesson's safety notes first, VO-d1), cuts it
// into the player's pages, applies the pronunciation list exported from the back office (VO-6) to
// what the voice is given, asks the voice for each page, turns the voice's WAV into Opus and MP3
// with ffmpeg and writes content/<kind>/<id>/narration/<lang>.json with the word timings and the
// text's hash. The file says `reviewed_by: null`, so it stays off the site until a person listens
// to it all (VO-5).
//
// The voice is one of the engines listed in engines.ts (--engine, default kokoro; ADR-0031): only
// engines whose code and weights allow commercial use (VO-13). `--sample <wav>` gives a cloning
// engine a consented adult's voice (VO-14). Each engine's helper beside this file reads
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
import { HOME_STEP } from '../../apps/web/src/lessons/steps.ts';
import { homeMarkdown, homeVoiceText, markdownSections } from '../../apps/web/src/voice/home.ts';
import { lessonVoiceText } from '../../apps/web/src/voice/lesson.ts';
import { voiceText } from '../../apps/web/src/voice/text.ts';
import { engineCommand, engineFor, ENGINES } from './engines.ts';
import { pageStarts, pagesOf, spokenWords, type Pronunciation, type Timed } from './plan.ts';

/**
 * What voice-make reads: topics (their body), lessons (safety notes first, VO-d1) and Try at home
 * pages (`home`: the lesson's question for the parent, then its `## Try at home` section, VO-d2a).
 */
export const KINDS = ['cyber', 'machines', 'electronics', 'lessons', 'home', 'courses'] as const;
/** The player's limit per page audio file (read/narration.ts PAGE_AUDIO_MAX_BYTES). */
const PAGE_MAX = 600 * 1024;

/** The body of a Markdown file: everything after its front matter. */
export function bodyOf(markdown: string): string {
  const text = markdown.replace(/\r\n/g, '\n');
  const m = /^---\n[\s\S]*?\n---\n?/.exec(text);
  return m ? text.slice(m[0].length) : text;
}

/** A YAML list item as lesson files write it: plain, or in double or single quotes. */
function listItem(raw: string): string {
  const v = raw.trim();
  if (v.startsWith('"')) return JSON.parse(v) as string;
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (/^[|>]/.test(v)) throw new Error('a safety note must be on one line');
  return v.replace(/\s+#.*$/, '');
}

/**
 * A lesson's safety notes, in order: `safety.notes` in index.md, `safety_notes` in a translation.
 * Read straight from the front matter, as the lesson files write them (one note per line).
 */
export function safetyNotes(markdown: string, english: boolean): string[] {
  const front = /^---\n([\s\S]*?)\n---/.exec(markdown.replace(/\r\n/g, '\n'))?.[1] ?? '';
  const lines = front.split('\n');
  let at = lines.indexOf(english ? 'safety:' : 'safety_notes:');
  if (at < 0) return [];
  if (english) {
    // `notes:` is one of the lines indented under `safety:`.
    const end = lines.findIndex((l, i) => i > at && !/^\s/.test(l));
    const block = lines.slice(at + 1, end < 0 ? lines.length : end);
    const n = block.findIndex((l) => /^\s+notes:\s*$/.test(l));
    if (n < 0) return [];
    at += 1 + n;
  }
  const notes: string[] = [];
  for (const line of lines.slice(at + 1)) {
    const m = /^\s*- (.*)$/.exec(line);
    if (!m) break;
    notes.push(listItem(m[1] ?? ''));
  }
  return notes;
}

/** One plain front matter value (`home_question: "…"`), as the lesson files write it. */
export function frontValue(markdown: string, key: string): string | null {
  const front = /^---\n([\s\S]*?)\n---/.exec(markdown.replace(/\r\n/g, '\n'))?.[1] ?? '';
  const line = front.split('\n').find((l) => l.startsWith(`${key}:`));
  if (!line) return null;
  const v = line.slice(key.length + 1).trim();
  return v ? listItem(v) : null;
}

/**
 * A Try at home page's words (VO-d2a), as the page reads them: the question, then the section,
 * found by position against the English lesson's headings so a translated heading works too.
 */
export function homeText(markdown: string, english: string): string {
  const question = frontValue(markdown, 'home_question');
  const steps = markdownSections(bodyOf(english)).map((s) =>
    (s.split('\n')[0] ?? '').replace(/^##\s+/, '').trim()
  );
  const section = homeMarkdown(bodyOf(markdown), steps, HOME_STEP);
  if (!question || !section) throw new Error('the lesson has no home_question or ## Try at home');
  return homeVoiceText(question, section);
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

/** The largest weekly question clip (voice/phrases.ts PHRASE_AUDIO_MAX_BYTES). */
const CLIP_MAX = 120 * 1024;

/** A weekly question's clip name: its week and band, e.g. 2027-w03-r-2. */
export const weeklyClipName = (week: string, band: string): string =>
  `${week}-${band}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');

interface WeeklyQuestion {
  week: string;
  band: string;
  question: Record<string, string>;
  reviewed_by: string | null;
}

/**
 * The weekly questions' voice notes (VO-d2b): one clip per reviewed question in `lang`, written as
 * a phrase list in content/home/voice/<lang>.json (`reviewed_by: null` until a person has listened
 * to every clip). Returns the list's path.
 */
export function makeWeekly(o: Omit<MakeOptions, 'kind' | 'id'>): string {
  if (!/^[a-z]{2,3}$/.test(o.lang)) throw new Error('--lang is a language code, e.g. en');
  if (!o.credit.trim()) throw new Error('--credit is required (it shows beside the player)');
  const data = JSON.parse(
    readFileSync(join(o.root, 'content', 'home', 'questions.json'), 'utf8')
  ) as { questions: WeeklyQuestion[] };
  const wanted = data.questions.filter((q) => q.reviewed_by && q.question[o.lang]?.trim());
  if (wanted.length === 0) throw new Error(`no reviewed weekly questions in ${o.lang} yet`);
  const out = join(o.root, 'content', 'home', 'voice');
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'voice-make-'));
  try {
    const clips = wanted.map((q) => {
      const text = q.question[o.lang] ?? '';
      const name = weeklyClipName(q.week, q.band);
      const wav = join(work, `${name}.wav`);
      const words = text.match(/\S+/g) ?? [];
      const said = spokenWords(words, o.pronunciations)
        .map((s) => s.text)
        .filter(Boolean)
        .join(' ');
      const [cmd = '', ...args] = o.engine;
      run(cmd, args, JSON.stringify({ text: said, voice: o.voice, lang: o.lang, wav }));
      if (!existsSync(wav)) throw new Error(`the voice wrote no audio for ${name}`);
      const quiet = ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1'];
      run('ffmpeg', [...quiet, '-c:a', 'libopus', '-b:a', '24k', join(out, `${name}.opus`)]);
      run('ffmpeg', [...quiet, '-c:a', 'libmp3lame', '-b:a', '48k', join(out, `${name}.mp3`)]);
      for (const f of [`${name}.opus`, `${name}.mp3`]) {
        const size = statSync(join(out, f)).size;
        if (size > CLIP_MAX) {
          throw new Error(`${f} is ${Math.round(size / 1024)} KB; a clip may be at most 120 KB`);
        }
      }
      return { text, audio: `${name}.opus`, mp3: `${name}.mp3` };
    });
    const file = join(out, `${o.lang}.json`);
    const list = { voice: 'ai', credit: o.credit.trim(), reviewed_by: null, clips };
    writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`);
    return file;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Make the files; returns the narration file's path. */
export function make(o: MakeOptions): string {
  if (!(KINDS as readonly string[]).includes(o.kind)) {
    throw new Error(`--kind must be one of ${KINDS.join(', ')}`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.id)) throw new Error('--id is not a topic or lesson id');
  if (!/^[a-z]{2,3}$/.test(o.lang)) throw new Error('--lang is a language code, e.g. en');
  if (!o.credit.trim()) throw new Error('--credit is required (it shows under the player)');
  // A Try at home page reads its lesson's file; its recording sits in content/home/<lesson>/.
  const home = o.kind === 'home';
  // A teacher course module (VO-d4) lives in content/courses/modules/<id>.
  const folder =
    o.kind === 'courses'
      ? join(o.root, 'content', 'courses', 'modules', o.id)
      : join(o.root, 'content', o.kind, o.id);
  const lessonFolder = home ? join(o.root, 'content', 'lessons', o.id) : folder;
  const source = join(lessonFolder, o.lang === 'en' ? 'index.md' : `index.${o.lang}.md`);
  if (!existsSync(source)) throw new Error(`${source} does not exist`);
  const markdown = readFileSync(source, 'utf8');
  const body = bodyOf(markdown);
  const text = home
    ? homeText(markdown, readFileSync(join(lessonFolder, 'index.md'), 'utf8'))
    : o.kind === 'lessons'
      ? lessonVoiceText(safetyNotes(markdown, o.lang === 'en'), body)
      : body;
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
      engine: { type: 'string' },
      sample: { type: 'string' }
    }
  });
  try {
    if (values.engine === 'help') {
      for (const e of ENGINES) {
        console.log(`${e.id}: ${e.about}. Code ${e.code.name}, weights ${e.weights.name}.`);
      }
      process.exit(0);
    }
    if (!values.voice) throw new Error('--voice is required (a voice from the register)');
    const list = values.pronunciations
      ? readPronunciations(JSON.parse(readFileSync(values.pronunciations, 'utf8')))
      : [];
    if (values.sample && !existsSync(values.sample)) throw new Error(`${values.sample} is missing`);
    const engine = engineCommand(
      engineFor(values.engine ?? 'kokoro', values.lang ?? 'en'),
      import.meta.dirname,
      values.sample
    );
    const common = {
      root: join(import.meta.dirname, '..', '..'),
      lang: values.lang ?? 'en',
      voice: values.voice,
      credit: values.credit ?? '',
      pronunciations: list,
      engine
    };
    if (values.kind === 'weekly') {
      // VO-d2b: the weekly questions' voice notes, a phrase list; no --id.
      const file = makeWeekly(common);
      console.log(`Made ${file}. Listen to every clip, then set reviewed_by (VO-5).`);
    } else {
      const file = make({ ...common, kind: values.kind ?? '', id: values.id ?? '' });
      console.log(`Made ${file}. Listen to every page, then approve it in the back office (VO-5).`);
    }
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
