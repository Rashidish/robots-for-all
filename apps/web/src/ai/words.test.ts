import { describe, expect, it } from 'vitest';
import { bucket, wordFeatures, words, WORD_FEATURES } from './words';
import { guess, train } from './model';

describe('word features', () => {
  it('splits into lower-case words and drops a plural s', () => {
    expect(words('You WON prizes!! Click now, 100%')).toEqual([
      'you',
      'won',
      'prize',
      'click',
      'now',
      '100'
    ]);
    expect(words('Ngiyabonga kakhulu')).toEqual(['ngiyabonga', 'kakhulu']);
    expect(words('class')).toEqual(['class']);
  });

  it('hashes the same way every time', () => {
    expect(bucket('prize')).toBe(bucket('prize'));
    expect(bucket('prize')).toBeLessThan(WORD_FEATURES);
  });

  it('gives null for no words and unit-length numbers otherwise', () => {
    expect(wordFeatures('  !! ')).toBeNull();
    const f = wordFeatures('win a prize, win now') ?? [];
    expect(f).toHaveLength(WORD_FEATURES);
    expect(Math.hypot(...f)).toBeCloseTo(1);
  });

  it('a word model sorts a new scam message', () => {
    const scam = [
      'You won a prize, click the link now',
      'Urgent: your bank account is blocked, send your PIN',
      'Claim your free airtime prize today',
      'Send the code we sent you to win money',
      'Click this link to get free money now'
    ];
    const safe = [
      'See you at robotics club after school',
      "Mum, I am at Thandi's house doing homework",
      'Can you bring the cardboard and glue tomorrow',
      'Our robot won the class race today',
      'Dinner is at six, please come home'
    ];
    const classes = [
      { id: 'c1', name: 'scam', picture: 'NO' },
      { id: 'c2', name: 'safe', picture: 'YES' }
    ];
    const samples = [
      ...scam.map((t) => ({ classId: 'c1', features: wordFeatures(t) ?? [] })),
      ...safe.map((t) => ({ classId: 'c2', features: wordFeatures(t) ?? [] }))
    ];
    const model = train('words', classes, samples);
    expect(guess(model, wordFeatures('Click now to claim your free prize') ?? [], 0).classId).toBe(
      'c1'
    );
    expect(
      guess(model, wordFeatures('See you at club after school tomorrow') ?? [], 0).classId
    ).toBe('c2');
  });
});
