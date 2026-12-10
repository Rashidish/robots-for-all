// Junior grid programs (spec docs/specs/junior.md FR-2 to FR-5).
import { describe, expect, it } from 'vitest';
import {
  checkPattern,
  isPattern,
  patternCompletion,
  patternError,
  patternPeriod,
  capsProblems,
  cardsLeft,
  chooseAnswer,
  keepsGiven,
  parsonsLeft,
  predictAnswer,
  type Block,
  cardCount,
  expand,
  fewestBlocks,
  type Mission,
  missionProblems,
  robotSteps,
  runJunior
} from './junior';

const water: Mission = {
  id: 'rhino-to-water',
  grades: [2],
  term: 2,
  caps: ['C.1', 'C.2'],
  kind: 'build',
  mode: 'turns',
  grid: { cols: 4, rows: 4 },
  start: { cell: 'A1', heading: 'E' },
  target: 'D4',
  obstacles: ['B2'],
  blocks: ['forward', 'left', 'right', 'x3'],
  best: 3,
  theme: 'rhino-water'
};
// CAPS Grade R Terms 1–2 (FR-10): one arrow moves until a rock or the edge stops it.
const slide: Mission = {
  ...water,
  id: 'bee',
  grades: [0],
  term: 1,
  mode: 'arrows-slide',
  grid: { cols: 3, rows: 3 },
  obstacles: ['B3'],
  target: 'C3',
  blocks: ['north', 'east', 'south', 'west'],
  best: 2
};

describe('expand', () => {
  it('×N repeats the next block; a repeat with nothing (or another repeat) after it does nothing', () => {
    expect(expand(['x3', 'forward', 'right']).map((s) => s.action)).toEqual([
      'forward',
      'forward',
      'forward',
      'right'
    ]);
    expect(expand(['x3', 'forward']).map((s) => s.block)).toEqual([1, 1, 1]);
    expect(expand(['x2', 'x3', 'forward']).map((s) => s.action)).toEqual([
      'forward',
      'forward',
      'forward'
    ]);
    expect(expand(['forward', 'x4'])).toEqual([{ action: 'forward', block: 0 }]);
  });
});

describe('runJunior', () => {
  it('a program with repeat moves exactly the planned squares and turns', () => {
    const run = runJunior(water, ['x3', 'forward', 'right', 'x3', 'forward']);
    expect(run.outcome).toBe('reached');
    expect(run.stars).toBe(2);
    expect(
      run.steps.map(
        (s) => `${s.action}:${String.fromCharCode(65 + s.cell.col)}${s.cell.row + 1}${s.heading}`
      )
    ).toEqual([
      'forward:B1E',
      'forward:C1E',
      'forward:D1E',
      'right:D1S',
      'forward:D2S',
      'forward:D3S',
      'forward:D4S'
    ]);
    // The lit block for each step: the repeated block, not the "×".
    expect(run.steps.map((s) => s.block)).toEqual([1, 1, 1, 2, 4, 4, 4]);
  });

  it('reaching the target in more blocks than the best gets one star', () => {
    const long: Block[] = [
      'forward',
      'forward',
      'forward',
      'right',
      'forward',
      'forward',
      'forward'
    ];
    expect(runJunior(water, long)).toMatchObject({ outcome: 'reached', stars: 1 });
  });

  it('bumping a rock or the edge stops the robot where it is', () => {
    const rock = runJunior(water, ['forward', 'right', 'forward', 'forward']);
    expect(rock.outcome).toBe('bumped');
    expect(rock.steps.at(-1)).toMatchObject({ blocked: 'rock', cell: { col: 1, row: 0 } });
    expect(runJunior(water, ['left', 'forward']).outcome).toBe('off');
    expect(runJunior(water, ['forward']).outcome).toBe('not-there');
    expect(runJunior(water, ['stop', 'x3', 'forward']).steps).toHaveLength(1);
  });
});

describe('CAPS ways of moving (FR-10)', () => {
  it('Grade R slide: one arrow moves until a rock or the edge stops it, with no bump', () => {
    // East from A1 slides to C1 (the edge); south slides to C3.
    const run = runJunior(slide, ['east', 'south']);
    expect(run.outcome).toBe('reached');
    expect(run.stars).toBe(2);
    expect(run.steps.map((s) => s.block)).toEqual([0, 0, 1, 1]);
    // South slides to A3; then east is stopped by the rock at B3 straight away, so the bee only
    // turns to face it.
    const stopped = runJunior(slide, ['south', 'east']);
    expect(stopped.outcome).toBe('not-there');
    expect(stopped.steps.at(-1)).toMatchObject({ cell: { col: 0, row: 2 }, heading: 'E' });
  });

  it('Grades R–1 arrows: the robot faces the arrow and moves one square; repeats count', () => {
    const arrows: Mission = {
      ...water,
      mode: 'arrows',
      blocks: ['north', 'east', 'south', 'west', 'x3']
    };
    const run = runJunior(arrows, ['x3', 'east', 'x3', 'south']);
    expect(run).toMatchObject({ outcome: 'reached', stars: 2 });
    expect(fewestBlocks(arrows)).toBe(2);
    expect(runJunior(arrows, ['south', 'east']).outcome).toBe('bumped');
  });

  it('Grade 2 turns: turn around faces the other way', () => {
    const run = runJunior(water, ['around', 'forward']);
    expect(run.steps[0]?.heading).toBe('W');
    expect(run.outcome).toBe('off');
  });
});

describe('missions', () => {
  it('finds the fewest cards, a repeat number being part of its card (FR-11)', () => {
    expect(cardCount(['x3', 'forward', 'right'])).toBe(2);
    expect(fewestBlocks(water)).toBe(3);
    expect(fewestBlocks({ ...water, blocks: ['forward', 'right'] })).toBe(7);
    expect(fewestBlocks({ ...water, blocks: ['forward'] })).toBeNull();
  });

  it('a mission file must be solvable in its "best"', () => {
    expect(missionProblems(water, 'rhino-to-water')).toEqual([]);
    expect(missionProblems({ ...water, best: 4 }, 'rhino-to-water')).toEqual([
      'rhino-to-water: "best" is 4 but the fewest cards is 3'
    ]);
    expect(missionProblems({ ...water, blocks: ['forward'] }, 'rhino-to-water')).toEqual([
      "rhino-to-water: the target can't be reached with these blocks"
    ]);
    expect(missionProblems({ ...water, obstacles: ['D4'] }, 'rhino-to-water')).toEqual([
      'rhino-to-water: no rock on the start or the target'
    ]);
    expect(missionProblems({ ...water, grid: { cols: 9, rows: 4 } }, 'x').length).toBeGreaterThan(
      0
    );
  });

  it('a mission says its grades, term, CAPS codes, kind and way of moving (FR-9, FR-10)', () => {
    expect(missionProblems(slide, 'bee')).toEqual([]);
    expect(missionProblems({ ...water, caps: ['C.9', 'R.6'] }, 'rhino-to-water')).toEqual([
      'rhino-to-water: "C.9" is not a CAPS code (C.1–7, R.1–7, D.1–10; Grades 4–6: AC, RS, IE, AS or PAT.<grade>.<term>)'
    ]);
    expect(missionProblems({ ...water, caps: [] }, 'rhino-to-water')).toHaveLength(1);
    expect(missionProblems({ ...water, grades: [7] }, 'rhino-to-water')).toHaveLength(1);
    expect(missionProblems({ ...water, term: 5 }, 'rhino-to-water')).toHaveLength(1);
    // Arrows missions use arrows; Grade R slides have no repeats (one card, one action).
    expect(missionProblems({ ...water, mode: 'arrows' }, 'rhino-to-water')[0]).toContain(
      "arrows missions can't use forward, left, right"
    );
    expect(missionProblems({ ...slide, blocks: ['east', 'south', 'x2'] }, 'bee')[0]).toContain(
      "can't use x2"
    );
  });

  it('the same program as robot calls for the real cart: whole squares and 90° turns', () => {
    expect(robotSteps(water, ['x2', 'forward', 'left', 'back', 'beep'])).toEqual([
      { drive: 150 },
      { drive: 150 },
      { turn: -90 },
      { drive: -150 },
      { beep: true }
    ]);
    // Arrows become "turn to face, then drive"; a slide drives every square it moves.
    expect(robotSteps(slide, ['south', 'east'])).toEqual([
      { turn: 90 },
      { drive: 150 },
      { drive: 150 },
      { turn: -90 }
    ]);
  });
});

describe('mission kinds and card limits (FR-12, FR-14)', () => {
  const base: Mission = {
    id: 'm',
    grades: [1],
    term: 2,
    caps: ['C.3'],
    kind: 'build',
    mode: 'arrows',
    grid: { cols: 4, rows: 4 },
    start: { cell: 'A1', heading: 'E' },
    target: 'D3',
    obstacles: [],
    blocks: ['east', 'south', 'x2', 'x3'],
    best: 2,
    theme: 'rhino-water'
  };

  it('complete: a gap that can be filled; the given cards stay in place', () => {
    const m: Mission = {
      ...base,
      kind: 'complete',
      given: ['x3', 'east', null],
      best: 2
    };
    expect(missionProblems(m, 'm')).toEqual([]);
    expect(keepsGiven(m, ['x3', 'east', 'x2', 'south'])).toBe(true);
    expect(keepsGiven(m, ['east', 'x2', 'south'])).toBe(false);
    expect(missionProblems({ ...m, given: ['north', null] }, 'm')).toEqual(
      [
        'm: no way to fill the gaps reaches the goal',
        'm: "best" must be the number of cards when filled (2)'
      ].slice(0, 1)
    );
    expect(missionProblems({ ...m, given: ['x3', 'east'] }, 'm')).toEqual([
      'm: a "complete" program has 1 to 3 gaps (null)'
    ]);
  });

  it('fix and shorten: the given program must be wrong, or working but long', () => {
    expect(
      missionProblems({ ...base, kind: 'fix', given: ['x3', 'east', 'x3', 'south'] }, 'm')
    ).toEqual([]);
    expect(
      missionProblems({ ...base, kind: 'fix', given: ['x3', 'east', 'x2', 'south'] }, 'm')
    ).toEqual(['m: the program to fix already reaches the goal']);
    expect(
      missionProblems(
        { ...base, kind: 'shorten', given: ['east', 'east', 'east', 'south', 'south'] },
        'm'
      )
    ).toEqual([]);
    expect(
      missionProblems({ ...base, kind: 'shorten', given: ['x3', 'east', 'x2', 'south'] }, 'm')
    ).toEqual(['m: the program to shorten must have more cards than "best"']);
  });

  it('predict: the target is where the given program ends', () => {
    const m: Mission = { ...base, kind: 'predict', given: ['x2', 'east', 'south'], target: 'C2' };
    expect(predictAnswer(m)).toEqual({ col: 2, row: 1 });
    expect(missionProblems(m, 'm')).toEqual([]);
    expect(missionProblems({ ...m, target: 'D3' }, 'm')).toEqual([
      'm: "target" must be where the program ends (C2)'
    ]);
  });

  it('choose: exactly one option reaches the goal with the fewest cards', () => {
    const m: Mission = {
      ...base,
      kind: 'choose',
      options: [
        ['east', 'east', 'east', 'south', 'south'],
        ['x3', 'east', 'x2', 'south'],
        ['x3', 'east', 'south']
      ]
    };
    expect(chooseAnswer(m)).toBe(1);
    expect(missionProblems(m, 'm')).toEqual([]);
    expect(missionProblems({ ...m, options: [['x3', 'east', 'south'], ['east']] }, 'm')).toEqual([
      'm: exactly one option must reach the goal with the fewest cards'
    ]);
  });

  it('Parsons cards and a card limit: what is left, and the build checks', () => {
    const m: Mission = { ...base, cards: ['x3 east', 'x2 south'], best: 2 };
    expect(missionProblems(m, 'm')).toEqual([]);
    expect(parsonsLeft(m, ['x3', 'east'])).toEqual(
      new Map([
        ['x3 east', 0],
        ['x2 south', 1]
      ])
    );
    expect(missionProblems({ ...m, cards: ['x3 east', 'south'] }, 'm')).toEqual([
      'm: no order of the given "cards" reaches the goal'
    ]);
    const limited: Mission = { ...base, max_cards: 3 };
    expect(cardsLeft(limited, ['x3', 'east'])).toBe(2);
    expect(missionProblems({ ...base, max_cards: 1 }, 'm')).toEqual([
      'm: "max_cards" (1) is fewer than the fewest cards (2)'
    ]);
  });
});

describe('CAPS codes per grade (docs/caps-foundation-codes.md)', () => {
  it('rejects codes CAPS marks N/A for a grade, and unknown codes', () => {
    expect(capsProblems(['C.1', 'R.6', 'D.7'], [0])).toEqual([]);
    expect(capsProblems(['R.3', 'D.4', 'C.7'], [0])).toEqual([
      "R.3 isn't taught in Grade R (CAPS: N/A)",
      "D.4 isn't taught in Grade R (CAPS: N/A)",
      "C.7 isn't taught in Grade R (CAPS: N/A)"
    ]);
    expect(capsProblems(['D.5'], [1, 2])).toEqual(["D.5 isn't taught in Grade 1 (CAPS: N/A)"]);
    expect(capsProblems(['D.10'], [2])).toEqual(["D.10 isn't taught in Grade 2 (CAPS: N/A)"]);
    expect(capsProblems(['X.1'], [1])).toEqual([
      '"X.1" is not a CAPS code (C.1–7, R.1–7, D.1–10; Grades 4–6: AC, RS, IE, AS or PAT.<grade>.<term>)'
    ]);
    expect(capsProblems(['RS.4.1'], [1])).toEqual(["RS.4.1 isn't a CAPS code for Grade 1"]);
  });
});

describe('Grade 2 board features (FR-13)', () => {
  const g2: Mission = {
    id: 'g',
    grades: [2],
    term: 3,
    caps: ['C.1'],
    kind: 'build',
    mode: 'turns',
    grid: { cols: 4, rows: 4 },
    start: { cell: 'A1', heading: 'E' },
    target: 'A4',
    obstacles: [],
    blocks: ['forward', 'left', 'right', 'x3'],
    best: 5,
    theme: 'rhino-water'
  };

  it('collect, in order: the goal counts only after everything, in the right order', () => {
    const m: Mission = { ...g2, collect: ['D1', 'D4'], in_order: true };
    expect(runJunior(m, ['right', 'x3', 'forward']).outcome).toBe('missed');
    const way: Block[] = ['x3', 'forward', 'right', 'x3', 'forward', 'right', 'x3', 'forward'];
    expect(runJunior(m, way)).toMatchObject({ outcome: 'reached', stars: 2 });
    expect(runJunior(m, way).steps.at(-1)?.got).toBe(3);
    expect(missionProblems(m, 'g')).toEqual([]);
  });

  it('no-go squares end the run; logs block walking but can be jumped', () => {
    expect(runJunior({ ...g2, no_go: ['B1'] }, ['forward']).outcome).toBe('burnt');
    const log: Mission = {
      ...g2,
      target: 'D1',
      logs: ['B1'],
      blocks: ['forward', 'jump', 'left', 'right'],
      best: 2
    };
    expect(runJunior(log, ['forward']).outcome).toBe('bumped');
    expect(runJunior(log, ['jump', 'forward'])).toMatchObject({ outcome: 'reached', stars: 2 });
    expect(runJunior({ ...log, obstacles: ['C1'], logs: ['B1'] }, ['jump']).outcome).toBe('bumped');
    expect(missionProblems(log, 'g')).toEqual([]);
    expect(missionProblems({ ...log, mode: 'arrows', blocks: ['east'] }, 'g')).toContain(
      'g: logs, jumps and IF tiles are for Grade 2 (mode "turns")'
    );
  });

  it('enter from outside and leave from the goal', () => {
    const m: Mission = {
      ...g2,
      start: { cell: 'A2', heading: 'E', outside: true },
      target: 'D2',
      leave: 'E',
      best: 1
    };
    const run = runJunior(m, ['x5', 'forward']);
    expect(run.outcome).toBe('reached');
    expect(run.steps.at(-1)?.cell).toEqual({ col: 4, row: 1 });
    expect(runJunior(m, ['x4', 'forward']).outcome).toBe('not-there');
    expect(missionProblems({ ...m, blocks: ['forward', 'x5'] }, 'g')).toEqual([]);
    expect(missionProblems({ ...m, leave: 'N' }, 'g')).toContain(
      'g: leave must point off the board from the target square'
    );
  });

  it('IF tiles: a rule card turns the robot on every yellow tile, and counts as one card', () => {
    const m: Mission = {
      ...g2,
      start: { cell: 'A4', heading: 'N' },
      target: 'D2',
      tiles: ['A1', 'D1'],
      blocks: ['forward', 'left', 'right', 'when_right', 'x2', 'x3', 'x5'],
      best: 3
    };
    const run = runJunior(m, ['when_right', 'x5', 'forward', 'x2', 'forward']);
    expect(run).toMatchObject({ outcome: 'reached', stars: 2 });
    expect(run.steps.filter((s) => s.action === 'when_right')).toHaveLength(2);
    expect(fewestBlocks(m)).toBe(3);
    expect(missionProblems({ ...m, blocks: ['forward', 'right', 'x3'] }, 'g')).toContain(
      'g: IF tiles need a rule card (when_left or when_right) in the blocks'
    );
  });

  it('the real cart drives two squares for a jump', () => {
    const m: Mission = { ...g2, target: 'D1', logs: ['B1'], blocks: ['jump'], best: 1 };
    expect(robotSteps(m, ['jump'])).toEqual([{ drive: 150 }, { drive: 150 }]);
  });
});

describe('patterns (FR-12 pattern)', () => {
  it('finds the repeat, completes gaps, and finds the one odd card', () => {
    expect(patternPeriod(['east', 'north', 'east', 'north'])).toBe(2);
    expect(patternPeriod(['east', 'north', 'south', 'east'])).toBeNull();
    expect(patternCompletion(['east', 'east', 'south', 'east', null, 'south'])).toEqual([
      'east',
      'east',
      'south',
      'east',
      'east',
      'south'
    ]);
    expect(patternError(['north', 'south', 'north', 'south', 'south', 'south'])).toBe(4);
    expect(isPattern(['beep', 'light', 'beep', 'light'])).toBe(true);
    expect(isPattern(['beep', 'light', 'beep'])).toBe(false);
  });

  it('pattern missions have no board and exactly one answer', () => {
    const m: Mission = {
      id: 'p',
      grades: [1],
      term: 2,
      caps: ['C.6'],
      kind: 'pattern',
      task: 'copy',
      mode: 'arrows',
      pattern: ['east', 'north', 'east', 'north'],
      blocks: ['east', 'north'],
      best: 4,
      theme: 'bee-flower'
    } as unknown as Mission;
    expect(missionProblems(m, 'p')).toEqual([]);
    expect(checkPattern(m, ['east', 'north', 'east', 'north'])).toBe(true);
    expect(missionProblems({ ...m, pattern: ['east', 'north', 'north', 'east'] }, 'p')).toEqual([
      'p: the row to copy must be a repeating pattern'
    ]);
    expect(
      missionProblems({ ...m, task: 'error', pattern: ['east', 'east', 'east', 'east'] }, 'p')
    ).toEqual(['p: exactly one card must break the pattern']);
    expect(missionProblems({ ...m, caps: ['C.7'], grades: [0] }, 'p')).toContain(
      "p: C.7 isn't taught in Grade R (CAPS: N/A)"
    );
  });
});
