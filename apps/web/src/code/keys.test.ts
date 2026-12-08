import { describe, expect, it } from 'vitest';
import { complete, indent, KEYS, lineCount, suggest, typeKey, unindent, wordAt } from './keys';

describe('the code keyboard bar (PY-3)', () => {
  it('types a key and puts the caret inside brackets', () => {
    const brackets = KEYS.find((k) => k.text === '()') ?? { text: '()' };
    expect(typeKey('sleep', 5, 5, brackets)).toEqual({ value: 'sleep()', caret: 6 });
    const loop = KEYS.find((k) => k.text.startsWith('while')) ?? { text: '' };
    expect(typeKey('', 0, 0, loop)).toEqual({ value: 'while True:\n    ', caret: 16 });
  });

  it('indents and un-indents the caret line, or every selected line', () => {
    expect(indent('a\nb', 2, 2)).toEqual({ value: 'a\n    b', caret: 6 });
    expect(indent('a\nb', 0, 3)).toEqual({ value: '    a\n    b', caret: 11 });
    expect(unindent('x\n    y', 6, 6)).toEqual({ value: 'x\ny', caret: 2 });
    expect(unindent('  a\n      b', 0, 11).value).toBe('a\n  b');
    expect(unindent('a', 1, 1)).toEqual({ value: 'a', caret: 1 });
  });

  it('suggests micro:bit and robot names for the word being typed', () => {
    expect(wordAt('x = display.sc', 14)).toBe('display.sc');
    expect(suggest('display.sc')).toEqual(['display.scroll()']);
    expect(suggest('rfa')).toContain('rfa_robot.motor()');
    expect(suggest('imp')).toEqual(['import rfa_robot']);
    expect(suggest('d')).toEqual([]);
    expect(suggest('BUTTON_A.W')).toEqual(['button_a.was_pressed()']);
  });

  it('finishes the word with the caret inside the brackets', () => {
    expect(complete('    disp', 8, 'display.scroll()')).toEqual({
      value: '    display.scroll()',
      caret: 19
    });
    expect(complete('Image.H', 7, 'Image.HEART')).toEqual({ value: 'Image.HEART', caret: 11 });
  });

  it('counts lines for the numbers beside the code', () => {
    expect(lineCount('a\nb\n')).toBe(3);
  });
});
