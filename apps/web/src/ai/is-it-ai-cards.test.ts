import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cardProblems, isItAiCards, pictureName, type CardsStatus } from './is-it-ai-cards';
import { IS_IT_AI } from './unplugged';

const dir = new URL('../../../../content/ai/is-it-ai/', import.meta.url);
const pictures = Object.fromEntries(
  readdirSync(new URL('pictures/', dir)).map((f) => [
    f.replace(/\.svg$/, ''),
    readFileSync(new URL(`pictures/${f}`, dir), 'utf8')
  ])
);
const status = JSON.parse(readFileSync(new URL('cards.json', dir), 'utf8')) as CardsStatus;

describe('Is it AI? picture cards', () => {
  it('has a wordless picture for each of the twelve things', () => {
    expect(cardProblems(pictures, status)).toEqual([]);
    expect(Object.keys(pictures).sort()).toEqual(IS_IT_AI.map((c) => pictureName(c.key)).sort());
  });

  it('shows on the drafts preview only until reviewed', () => {
    expect(status.reviewed_by).toBeNull();
    expect(isItAiCards(pictures, status, true)).toHaveLength(12);
    expect(isItAiCards(pictures, status, false)).toEqual([]);
    const published = { ...status, status: 'published' as const, reviewed_by: 'A Person' };
    expect(isItAiCards(pictures, published, false)).toHaveLength(12);
  });

  it('fails on a missing picture, words, scripts or an extra picture', () => {
    const rest = Object.fromEntries(Object.entries(pictures).filter(([name]) => name !== 'kettle'));
    expect(cardProblems(rest, status)).toEqual(['Is it AI? card "kettle" has no picture']);
    const worded = { ...pictures, kettle: '<svg><text x="1">Kettle</text></svg>' };
    expect(cardProblems(worded, status)[0]).toContain('carries words: Kettle');
    const script = { ...pictures, alarm: '<svg onload="x()"></svg>' };
    expect(cardProblems(script, status)[0]).toContain('script');
    expect(cardProblems({ ...pictures, toaster: '<svg></svg>' }, status)).toHaveLength(1);
    expect(cardProblems(pictures, { ...status, status: 'published' })).toHaveLength(1);
  });
});
