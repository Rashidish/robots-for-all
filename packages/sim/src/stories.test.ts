import { describe, expect, it } from 'vitest';
import {
  propsGone,
  retell,
  retellProblems,
  type RetellStory,
  type RowCard,
  startSquare,
  type Story,
  storyProblems,
  stripFlags,
  stripMet,
  stripMetBy,
  timeline,
  unroll
} from './stories';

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
    const withLine = story();
    const rhino = withLine.cast[0];
    if (rhino) rhino.line = { id: 'abc123', voice: 'giant' };
    expect(storyProblems(withLine)).toEqual([]);
    if (rhino) rhino.line = { id: 'ABC', voice: 'lion' as never };
    expect(storyProblems(withLine)).toEqual([
      'cast 1: line must have an id and one of the six voices'
    ]);
  });

  it('finds a free start square for each new character', () => {
    expect(startSquare([])).toEqual([1, 3]);
    expect(startSquare([{ at: [1, 3] }])).toEqual([1, 2]);
  });
});

describe('Retell', () => {
  const story: RetellStory = {
    id: 'robot-tidies',
    scenes: ['classroom'],
    grades: [0, 1, 2],
    term: 3,
    caps: ['R.1'],
    props: [
      { prop: 'litter', at: [3, 4] },
      { prop: 'bin', at: [7, 4] }
    ],
    cast: [
      { character: 'robot', at: [2, 4] },
      { character: 'girl', at: [0, 3] }
    ],
    strip: [
      { who: 0, reach: [3, 4] },
      { who: 0, reach: [7, 4] },
      { who: 1, card: 'speak' }
    ],
    solution: [[{ card: 'east', times: 5 }], [{ card: 'wait', times: 5 }, { card: 'speak' }]],
    best: 3
  };
  const run = (rows: RowCard[][]) => retell(story, 'classroom', rows, {});

  it('passes with the fewest cards for two stars, more cards for one', () => {
    expect(run(story.solution)).toMatchObject({ met: 3, done: true, stars: 2 });
    expect(
      run([
        [{ card: 'east' }, { card: 'east', times: 4 }],
        [{ card: 'wait', times: 5 }, { card: 'speak' }]
      ])
    ).toMatchObject({ done: true, stars: 1 });
  });

  it('says how far it got when the order is wrong', () => {
    // The girl cheers before the robot has reached the bin.
    expect(run([[{ card: 'east', times: 5 }], [{ card: 'speak' }]])).toMatchObject({
      met: 2,
      done: false,
      stars: 0
    });
    expect(run([[], []])).toMatchObject({ met: 0, done: false });
  });

  it('a step can happen at the same moment as the one before', () => {
    const ticks = timeline({
      scene: 'city',
      cast: [
        { character: 'boy', at: [0, 0], row: [{ card: 'speak' }] },
        { character: 'girl', at: [1, 0], row: [{ card: 'speak' }] }
      ]
    });
    expect(
      stripMet(
        ticks,
        [
          { who: 0, card: 'speak' },
          { who: 1, card: 'speak' },
          { who: 1, place: 'bus-stop' }
        ],
        { 'bus-stop': [1, 0] }
      )
    ).toBe(3);
  });

  it('picks up litter and seeds when a character reaches them, but not the bin', () => {
    const { ticks } = run(story.solution);
    const gone = propsGone(story, ticks);
    expect([...(gone[0] ?? [])]).toEqual([]);
    expect([...(gone[1] ?? [])]).toEqual([0]);
    expect([...(gone.at(-1) ?? [])]).toEqual([0]);
  });

  it('puts a numbered flag where each reach or place picture says to go (S-11)', () => {
    expect(
      stripFlags(
        [
          { who: 0, reach: [3, 4] },
          { who: 1, card: 'speak' },
          { who: 1, place: 'bus-stop' }
        ],
        { 'bus-stop': [5, 3] }
      )
    ).toEqual([
      { n: 1, who: 0, at: [3, 4] },
      { n: 3, who: 1, at: [5, 3], place: 'bus-stop' }
    ]);
  });

  it('counts the strip pictures met by each tick, so flags turn green while it plays', () => {
    const { ticks } = run(story.solution);
    const by = stripMetBy(ticks, story.strip, {});
    expect(by[0]).toBe(0);
    expect(by[1]).toBe(1);
    expect(by.at(-1)).toBe(3);
    expect(by).toEqual([...by].sort((a, b) => a - b));
  });

  it('refuses a flag on a start square, where a character would hide it', () => {
    expect(
      retellProblems(
        {
          ...story,
          strip: [...story.strip.slice(0, 2), { who: 0, reach: [0, 3] }],
          solution: [[{ card: 'east', times: 5 }], []],
          best: 1
        },
        'robot-tidies',
        { classroom: {} },
        () => []
      )
    ).toEqual(['robot-tidies: strip picture 3: its flag in "classroom" is on a start square']);
  });

  it('checks a story file: the strip, places, props and that the solution tells it', () => {
    const caps = () => [];
    expect(retellProblems(story, 'robot-tidies', { classroom: {} }, caps)).toEqual([]);
    expect(
      retellProblems(
        {
          ...story,
          props: [{ prop: 'cake', at: [9, 9] }],
          strip: [{ who: 3, place: 'moon' }, { who: 0 }],
          best: 9
        },
        'robot-tidies',
        { classroom: {} },
        caps
      )
    ).toEqual([
      'robot-tidies: prop 1 must be one of ball, bin, litter, seed',
      'robot-tidies: prop 1 must be a square on the 8 × 5 stage',
      'robot-tidies: the strip has 3–4 pictures',
      'robot-tidies: strip picture 1: "who" must be a cast number from 0',
      'robot-tidies: strip picture 1: scene "classroom" has no place "moon"',
      'robot-tidies: strip picture 2: give one of reach, place or card'
    ]);
    expect(retellProblems({ ...story, best: 2 }, 'robot-tidies', { classroom: {} }, caps)).toEqual([
      'robot-tidies: "best" is 2 but the solution uses 3 cards'
    ]);
    expect(
      retellProblems(
        { ...story, solution: [[{ card: 'east' }], []], best: 1 },
        'robot-tidies',
        { classroom: {} },
        caps
      )
    ).toEqual([`robot-tidies: the solution doesn't tell the story in "classroom" (1 of 3)`]);
  });
});
