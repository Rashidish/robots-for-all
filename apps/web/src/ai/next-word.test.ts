import { describe, expect, it } from 'vitest';
import { END, MAX_SENTENCES, NextWord, START, tokens } from './next-word';

const CLASS = [
  'The robot moves forward.',
  'The robot turns left.',
  'The robot turns right.',
  'The rhino eats grass.',
  "Don't touch the motor!"
];

describe('guess the next word', () => {
  it('splits sentences into lower-case words', () => {
    expect(tokens('The Robot  turns, LEFT!')).toEqual(['the', 'robot', 'turns', 'left']);
    expect(tokens('Don’t stop')).toEqual(["don't", 'stop']);
    expect(tokens('Ngiyabonga kakhulu')).toEqual(['ngiyabonga', 'kakhulu']);
  });

  it('counts which word follows which, most often first', () => {
    const m = new NextWord(CLASS);
    expect(m.sentences).toBe(5);
    const after = m.guesses('robot');
    expect(after.map((g) => g.word)).toEqual(['turns', 'moves']);
    expect(after[0]?.share).toBeCloseTo(2 / 3);
    expect(m.guesses(START)[0]).toMatchObject({ word: 'the', count: 4 });
    expect(m.guesses('turns').map((g) => g.word)).toEqual(['left', 'right']);
    expect(m.guessAfter('I saw the')).toEqual(m.guesses('the'));
    expect(m.guessAfter('zebra')).toEqual([]);
  });

  it('writes on one word at a time until a sentence ends', () => {
    const m = new NextWord(CLASS);
    expect(m.writeOn('')).toEqual(['the', 'robot', 'turns', 'left']);
    expect(m.writeOn('the rhino')).toEqual(['eats', 'grass']);
    // By chance: the same seed gives the same words, and only words that followed.
    const a = m.writeOn('the', 10, 7);
    expect(m.writeOn('the', 10, 7)).toEqual(a);
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toContain(END);
  });

  it('keeps to its limits', () => {
    const many = Array.from({ length: MAX_SENTENCES + 50 }, (_, i) => `word${i} end`);
    expect(new NextWord(many).sentences).toBe(MAX_SENTENCES);
    expect(new NextWord(['', '!!!']).sentences).toBe(0);
    const loop = new NextWord(['go go go go go']);
    expect(loop.writeOn('go', 5)).toHaveLength(5);
  });
});
