import { describe, expect, it } from 'vitest';
import { SAMPLE, SPECIAL_SAMPLE } from '../../../../packages/thebuild/src/sample';
import { readingStories } from './stories';
import { loadSize, saveSize, voiceFor, wantsBigText } from './reading';

const t = (k: string) => `[${k}]`;
const fill = (k: string, v: Record<string, string | number>) => `[${k} ${JSON.stringify(v)}]`;

describe('The Build reading order', () => {
  const stories = readingStories(SAMPLE, t, fill);

  it('runs page by page, every story with a title and words', () => {
    const pages = stories.map((s) => s.page);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
    expect(new Set(pages)).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
    for (const s of stories) {
      expect(s.title.trim()).not.toBe('');
      expect(s.paragraphs.length + (s.code ? 1 : 0)).toBeGreaterThan(0);
    }
    expect(new Set(stories.map((s) => s.id)).size).toBe(stories.length);
  });

  it('keeps the quiz answers out and the bug as code', () => {
    const back = JSON.stringify(stories.filter((s) => s.id === 'quiz' || s.id === 'bug'));
    for (const q of SAMPLE.back.quiz) expect(back).not.toContain(q.a);
    expect(back).not.toContain(SAMPLE.back.bug.answer);
    expect(stories.find((s) => s.id === 'bug')?.code).toBe(SAMPLE.back.bug.code);
  });

  it('names levels in English and difficulty in words', () => {
    const mission = stories.find((s) => s.id === 'mission-0');
    expect(mission?.kicker).toMatch(/^(Starter|Pro|Expert) · \[build_gears/);
  });

  it('leaves out an empty slot', () => {
    const none = readingStories({ ...SAMPLE, maker: null, news: [] }, t, fill);
    expect(none.some((s) => s.id === 'maker' || s.id.startsWith('news-'))).toBe(false);
  });
});

describe('The Build reading settings', () => {
  it('keeps the text size on this device, within the five steps', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    };
    expect(loadSize(store)).toBe(1);
    saveSize(store, 3);
    expect(loadSize(store)).toBe(3);
    data.set('rfa-build-text-size', '9');
    expect(loadSize(store)).toBe(1);
    expect(loadSize(null)).toBe(1);
  });

  it('finds a voice for the language, local first, or none', () => {
    const voices = [
      { lang: 'en-US', localService: false },
      { lang: 'en_ZA', localService: true },
      { lang: 'af-ZA', localService: true }
    ];
    expect(voiceFor(voices, 'en')).toBe(voices[1]);
    expect(voiceFor(voices, 'zu')).toBeNull();
    expect(voiceFor([], 'en')).toBeNull();
  });

  it('reads big first with a large font or 200% zoom', () => {
    expect(wantsBigText(16, 1280, 1280)).toBe(false);
    expect(wantsBigText(24, 360, 360)).toBe(true);
    expect(wantsBigText(16, 1280, 640)).toBe(true);
    expect(wantsBigText(16, 0, 0)).toBe(false);
  });

  it('reads a special edition over its four pages, the results row by row', () => {
    const sp = readingStories(SPECIAL_SAMPLE, t, fill);
    expect(sp.map((s) => s.id)).toEqual([
      'cover',
      'story',
      'tips',
      'missions',
      'results',
      'turn',
      'thanks',
      'next'
    ]);
    expect(new Set(sp.map((s) => s.page))).toEqual(new Set([1, 2, 3, 4]));
    const results = sp.find((s) => s.id === 'results');
    expect(results?.paragraphs[0]).toContain('[build_special_winner]');
    expect(results?.paragraphs).toHaveLength(SPECIAL_SAMPLE.run.results.length + 1);
    expect(sp.find((s) => s.id === 'turn')?.paragraphs[0]).toContain('Starter · Pro · Expert');
  });
});
