import { describe, expect, it } from 'vitest';
import { fromFile } from '../code/files';
import { findProgram, stageOpens, starterLink } from './programs';

/** The program file a /code/#open=… link carries. */
function opened(link: string) {
  const code = /#open=([^&]+)/.exec(link)?.[1] ?? '';
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return fromFile(new TextDecoder().decode(bytes));
}

describe('starter program links', () => {
  it('open the lesson program as written, with its world', () => {
    const link = starterLink('p2-art-01', 'draw-a-square', 'art-floor') ?? '';
    // The editor knows a lesson opened it (mission strip and lesson filter, CE-3, CE-6).
    expect(link).toMatch(/^\/code\/#open=[A-Za-z0-9_-]+&from=p2-art-01&world=art-floor$/);
    expect(opened(link).name).toBe('Draw a square');
  });

  it('open it under a translated name, with exactly the same blocks (spec §2.6)', () => {
    const link = starterLink('p2-art-01', 'draw-a-square', null, 'Dweba isikwele') ?? '';
    const file = opened(link);
    expect(file.name).toBe('Dweba isikwele');
    expect(file.program).toEqual(findProgram('p2-art-01', 'draw-a-square')?.program);
  });

  it('name the Try it machine the program drives (machines TI-16)', () => {
    const link =
      starterLink(
        'p2-art-01',
        'draw-a-square',
        null,
        undefined,
        undefined,
        null,
        [],
        'gear-train'
      ) ?? '';
    expect(link).toMatch(/&machine=gear-train$/);
    expect(starterLink('p2-art-01', 'draw-a-square')).not.toContain('machine=');
  });

  it('give nothing for a program that does not exist', () => {
    expect(starterLink('p2-art-01', 'no-such-program')).toBeUndefined();
    // A Python pathway lesson (PY-2) tells the editor its stage.
    expect(starterLink('p2-art-01', 'draw-a-square', null, undefined, undefined, 3)).toMatch(
      /&stage=3$/
    );
    // Lesson checks (PY-5) come last, for the editor to tick.
    expect(
      starterLink('p2-art-01', 'draw-a-square', null, undefined, undefined, null, [
        { check: 'runs' },
        { check: 'number', min: 1, max: 6 }
      ])
    ).toMatch(/&checks=runs\.number-1-6$/);
  });
});

describe('the Python pathway Write and Build switch (MOD-g4y)', () => {
  it('keeps stages 3 and 4 out of the editor only while the switch is off', () => {
    expect(stageOpens(null, false)).toBe(true);
    expect(stageOpens(1, false)).toBe(true);
    expect(stageOpens(2, false)).toBe(true);
    expect(stageOpens(3, false)).toBe(false);
    expect(stageOpens(4, false)).toBe(false);
    expect(stageOpens(4, true)).toBe(true);
  });
});
