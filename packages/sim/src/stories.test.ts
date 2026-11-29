import { describe, expect, it } from 'vitest';
import { startSquare, type Story, storyProblems, timeline, unroll } from './stories';

const story = (over: Partial<Story> = {}): Story => ({
  scene: 'bush',
  cast: [
    { character: 'rhino', at: [1, 3], row: [{ card: 'east', times: 3 }, { card: 'speak' }] },
    { character: 'bird', at: [6, 1], row: [{ card: 'west' }] }
  ],
  ...over
});

describe('stories timeline', () => {
  it('unrolls repeats, remembering which card each step came from', () => {
    expect(unroll([{ card: 'east', times: 3 }, { card: 'speak' }])).toEqual([
      { card: 'east', from: 0 },
      { card: 'east', from: 0 },
      { card: 'east', from: 0 },
      { card: 'speak', from: 1 }
    ]);
  });

  it('plays every row at the same time, one tick per card', () => {
    const ticks = timeline(story());
    expect(ticks).toHaveLength(5);
    expect(ticks[1]?.map((s) => s.at)).toEqual([
      [2, 3],
      [5, 1]
    ]);
    // The bird's row has ended: it stays where it is.
    expect(ticks[3]?.[1]).toMatchObject({ at: [5, 1], acting: null, card: null });
    expect(ticks[4]?.[0]).toMatchObject({ at: [4, 3], acting: 'speak', card: 1 });
  });

  it('stops at the edge, grows and shrinks one size at a time, hides and shows', () => {
    const [, ...ticks] = timeline({
      scene: 'city',
      cast: [
        {
          character: 'robot',
          at: [0, 0],
          row: [
            { card: 'north' },
            { card: 'west' },
            { card: 'grow', times: 2 },
            { card: 'shrink', times: 3 },
            { card: 'hide' },
            { card: 'jump' },
            { card: 'show' }
          ]
        }
      ]
    });
    expect(ticks.map((t) => t[0]?.at)).toEqual(Array.from({ length: 10 }, () => [0, 0]));
    expect(ticks.map((t) => t[0]?.size)).toEqual([0, 0, 1, 1, 0, -1, -1, -1, -1, -1]);
    expect(ticks.map((t) => t[0]?.visible)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      true
    ]);
  });

  it('an empty cast or empty rows is just the start', () => {
    expect(timeline({ scene: 'garden', cast: [] })).toEqual([[]]);
  });
});

describe('story checks', () => {
  it('accepts a good story', () => {
    expect(storyProblems(story())).toEqual([]);
  });

  it('names what is wrong', () => {
    expect(
      storyProblems({
        scene: 'moon',
        cast: [
          { character: 'dragon', at: [8, 0], row: [{ card: 'fly' }, { card: 'east', times: 9 }] },
          { character: 'girl', at: [0, 0], skin: 4, hair: 1, row: [] },
          { character: 'boy', at: [0, 1], row: [] },
          { character: 'dog', at: [0, 2], row: [] },
          { character: 'hare', at: [0, 3], row: [] }
        ]
      })
    ).toEqual([
      'unknown scene "moon"',
      'cast: at most 4 characters',
      'cast 1: unknown character "dragon"',
      'cast 1: "at" must be a square on the 8 × 5 stage',
      'cast 1, card 1: unknown card "fly"',
      'cast 1, card 2: a repeat is 2–5',
      'cast 2: skin must be 0–3'
    ]);
    expect(storyProblems(null)).toEqual(['not a story']);
  });

  it('finds a free start square for each new character', () => {
    expect(startSquare([])).toEqual([1, 3]);
    expect(startSquare([{ at: [1, 3] }])).toEqual([1, 2]);
  });
});
