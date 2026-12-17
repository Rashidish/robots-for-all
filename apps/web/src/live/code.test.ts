import { describe, expect, it } from 'vitest';
import { NEW_PROGRAM, type Program } from '../../../../packages/blocks/src/index';
import { loadStore } from '../code/storage';
import {
  boardLights,
  boardMessage,
  codeMessage,
  copyToMyPrograms,
  decodeCode,
  encodeCode,
  mayShowCode,
  type CodeMessage
} from './code';

const program: Program = {
  version: 1,
  handlers: [
    { type: 'on_start', body: [] },
    { type: 'forever', body: [] }
  ]
};

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  };
}

describe('live code sharing (LS-6a)', () => {
  it('sends and reads a program, with the same checks as a program file', () => {
    const m = codeMessage('  Go   and stop ', program, 'print(1)') as CodeMessage;
    expect(m).toMatchObject({ t: 'code', name: 'Go and stop', python: 'print(1)' });
    expect(decodeCode(encodeCode(m))).toEqual(m);
    expect(decodeCode(encodeCode({ t: 'hide' }))).toEqual({ t: 'hide' });
  });

  it('refuses anything that is not a valid program or is too big', () => {
    expect(decodeCode('not json')).toBeNull();
    expect(decodeCode(JSON.stringify({ t: 'run', program }))).toBeNull();
    expect(
      decodeCode(
        JSON.stringify({
          t: 'code',
          name: 'x',
          program: { version: 1, handlers: [{ type: 'evil' }] }
        })
      )
    ).toBeNull();
    expect(decodeCode(JSON.stringify({ t: 'code', name: 'x', program, python: 42 }))).toBeNull();
    expect(decodeCode(' '.repeat(100_001))).toBeNull();
  });

  it('lets only the coach and co-hosts show code', () => {
    expect(mayShowCode('coach')).toBe(true);
    expect(mayShowCode('cohost')).toBe(true);
    expect(mayShowCode('learner')).toBe(false);
    expect(mayShowCode('phone')).toBe(false);
    expect(mayShowCode(null)).toBe(false);
  });

  it('copies into My programs as a new program, never over one', () => {
    const storage = memory();
    const m = codeMessage('', NEW_PROGRAM, undefined) as Extract<CodeMessage, { t: 'code' }>;
    const a = copyToMyPrograms(storage, m, 'Coach code', 1);
    const b = copyToMyPrograms(storage, m, 'Coach code', 2);
    expect(a).not.toBe(b);
    const store = loadStore(storage);
    expect(Object.keys(store.programs)).toHaveLength(2);
    expect(store.current).toBe(b);
    expect(store.programs[a ?? '']?.name).toBe('Coach code');
    expect(copyToMyPrograms(undefined, m, 'Coach code')).toBeNull();
  });

  it('passes the micro:bit display and pins on, checked (LS-6b)', () => {
    const heart = '.#.#./#####/#####/.###./..#..';
    const m = boardMessage(heart, [0, 1, 50]);
    expect(m).toEqual({ t: 'board', display: heart, pins: [0, 1, 50] });
    expect(decodeCode(encodeCode(m as CodeMessage))).toEqual(m);
    expect(boardLights(heart).filter(Boolean)).toHaveLength(16);
    expect(boardLights(heart)).toHaveLength(25);
    for (const [display, pins] of [
      ['.#.#./#####/#####/.###.', [0, 0, 0]],
      ['<img>/#####/#####/.###./..#..', [0, 0, 0]],
      [heart, [0, 0]],
      [heart, [0, 0, 101]],
      [heart, [0, 0.5, 0]],
      [heart, 'pins'],
      [7, [0, 0, 0]]
    ] as const) {
      expect(boardMessage(display, pins)).toBeNull();
    }
    expect(decodeCode(JSON.stringify({ t: 'board', display: heart }))).toBeNull();
  });
});
