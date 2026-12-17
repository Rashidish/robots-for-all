import { describe, expect, it } from 'vitest';
import { pageStarts, pagesOf, plainLine, spokenWords, wordKey } from './plan.ts';

describe('making a narration (voice VO-a2a)', () => {
  it('cuts a topic into the pages and words the player reads', () => {
    const body = [
      'An opening line.',
      '',
      '## How it works',
      '',
      'Someone **guesses** your [password](/cyber/passwords/).',
      '',
      '- Never share a `code`.',
      '1. Tell an adult.',
      '![A phone](images/phone.svg)',
      '## Red flags',
      ''
    ].join('\n');
    expect(pagesOf(body).map((p) => p.words.join(' '))).toEqual([
      'An opening line.',
      'How it works Someone guesses your password. Never share a code. Tell an adult.',
      'Red flags'
    ]);
    expect(plainLine('### A <b>bold</b> _word_')).toBe('A  bold  word');
  });

  it('gives the voice the list spelling, keeping each page word and its punctuation', () => {
    const words = ['Plug', 'in', 'the', 'micro:bit,', 'then', 'pay', 'R15.'];
    const spoken = spokenWords(words, [
      { word: 'micro:bit', say_as: 'micro bit' },
      { word: 'R15', say_as: 'fifteen rand' }
    ]);
    expect(spoken.map((s) => s.text).join(' ')).toBe(
      'Plug in the micro bit, then pay fifteen rand.'
    );
    expect(spoken.map((s) => s.from)).toEqual([0, 1, 2, 3, 3, 4, 5, 6, 6]);
    // Longest match first, any case.
    const two = spokenWords(
      ['The', 'Raspberry', 'Pi', 'Pico'],
      [
        { word: 'pi', say_as: 'pie' },
        { word: 'raspberry pi pico', say_as: 'raspberry pie pee-ko' }
      ]
    );
    expect(two.map((s) => s.text).filter(Boolean)).toEqual(['The', 'raspberry', 'pie', 'pee-ko']);
    expect(two.map((s) => s.from)).toEqual([0, 1, 1, 1, 2, 3]);
    expect(wordKey('Ça,')).toBe('ca');
  });

  it('matches the voice timings back to the page words, never going back', () => {
    const words = ['Plug', 'in', 'the', 'micro:bit,', '—', 'now.'];
    const spoken = spokenWords(words, [{ word: 'micro:bit', say_as: 'micro bit' }]);
    // The voice drops punctuation, reports it as its own token, and splits "now" oddly.
    const timed = [
      { text: 'Plug', start: 0.1 },
      { text: 'in', start: 0.4 },
      { text: 'the', start: 0.55 },
      { text: 'micro', start: 0.7 },
      { text: 'bit', start: 1.0 },
      { text: ',', start: 1.2 },
      { text: 'no', start: 1.6 },
      { text: 'w', start: 1.7 },
      { text: '.', start: 1.9 }
    ];
    expect(pageStarts(spoken, timed, words.length)).toEqual([0.1, 0.4, 0.55, 0.7, 1.0, 1.6]);
    // A voice that returns fewer words still gives every page word a time, in order.
    expect(pageStarts(spoken, timed.slice(0, 2), words.length)).toEqual([
      0.1, 0.4, 0.4, 0.4, 0.4, 0.4
    ]);
  });
});
