import { describe, expect, it } from 'vitest';
import {
  deviceVoiceAllowed,
  PIECE_MAX,
  pickVoice,
  pieces,
  splitWords,
  turn,
  wordAtChar,
  wordAtTime
} from './readalong';

describe('words (CY-6)', () => {
  it('splits on spaces and keeps punctuation with its word', () => {
    const text = '  Never share a code, ever.  ';
    expect(splitWords(text).map((w) => text.slice(w.start, w.end))).toEqual([
      'Never',
      'share',
      'a',
      'code,',
      'ever.'
    ]);
  });

  it('lights the word a character index falls in, or the one before a space', () => {
    const starts = [0, 6, 12, 14];
    expect(wordAtChar(starts, 0)).toBe(0);
    expect(wordAtChar(starts, 5)).toBe(0);
    expect(wordAtChar(starts, 6)).toBe(1);
    expect(wordAtChar(starts, 13)).toBe(2);
    expect(wordAtChar(starts, 400)).toBe(3);
    expect(wordAtChar(starts, -1)).toBe(-1);
    expect(wordAtChar([], 3)).toBe(-1);
  });

  it('lights the word a recording has reached (CY-7)', () => {
    const timings = [
      { word: 0, at: 0.2 },
      { word: 1, at: 0.6 },
      { word: 2, at: 1.1 }
    ];
    expect(wordAtTime(timings, 0)).toBe(-1);
    expect(wordAtTime(timings, 0.2)).toBe(0);
    expect(wordAtTime(timings, 0.9)).toBe(1);
    expect(wordAtTime(timings, 9)).toBe(2);
  });
});

describe('pieces for the device voice', () => {
  it('keeps a short block whole', () => {
    expect(pieces('Stop. Think. Tell an adult.')).toEqual([{ start: 0, end: 27 }]);
  });

  it('cuts a long block at sentence ends, covering every character once', () => {
    const sentence = 'A real bank never asks for your one-time code on the phone. ';
    const text = sentence.repeat(10).trim();
    const out = pieces(text);
    expect(out.length).toBeGreaterThan(1);
    expect(out[0]?.start).toBe(0);
    expect(out.at(-1)?.end).toBe(text.length);
    for (let i = 1; i < out.length; i++) expect(out[i]?.start).toBe(out[i - 1]?.end);
    for (const p of out) {
      expect(p.end - p.start).toBeLessThanOrEqual(PIECE_MAX + 1);
      expect(text.slice(p.start, p.end).trim().endsWith('.')).toBe(true);
    }
  });

  it('falls back to spaces, and keeps a single very long word whole', () => {
    const words = 'word '.repeat(100).trim();
    const out = pieces(words, 50);
    expect(out.length).toBeGreaterThan(1);
    expect(out.map((p) => words.slice(p.start, p.end)).join('')).toBe(words);
    for (const p of out) expect(words.slice(p.start, p.end).startsWith('word')).toBe(true);
    const long = `${'x'.repeat(80)} end`;
    expect(pieces(long, 50).map((p) => long.slice(p.start, p.end))).toEqual([
      'x'.repeat(80) + ' ',
      'end'
    ]);
  });
});

describe('voices (CY-8, CY-9)', () => {
  it('uses the device voice only for languages a person has listened to', () => {
    expect(deviceVoiceAllowed('en')).toBe(true);
    expect(deviceVoiceAllowed('en-ZA')).toBe(true);
    expect(deviceVoiceAllowed('zu')).toBe(false);
  });

  it('picks a voice on the phone, South African English first', () => {
    const voices = [
      { lang: 'en-US', localService: false, name: 'online' },
      { lang: 'en-GB', localService: true, name: 'gb' },
      { lang: 'en_ZA', localService: true, name: 'za' },
      { lang: 'af-ZA', localService: true, name: 'af' }
    ];
    expect(pickVoice(voices, 'en')?.name).toBe('za');
    expect(pickVoice(voices, 'en-GB')?.name).toBe('gb');
    expect(pickVoice(voices.slice(0, 1), 'en')?.name).toBe('online');
    expect(pickVoice(voices, 'zu')).toBeNull();
    expect(pickVoice([], 'en')).toBeNull();
  });

  it('turns pages within the story', () => {
    expect(turn(0, -1, 4)).toBe(0);
    expect(turn(2, 1, 4)).toBe(3);
    expect(turn(3, 1, 4)).toBe(3);
    expect(turn(0, 1, 0)).toBe(0);
  });
});
