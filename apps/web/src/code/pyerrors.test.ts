import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe as group, expect, it } from 'vitest';
import {
  parseProgram,
  SAMPLES,
  toPython,
  type Program
} from '../../../../packages/blocks/src/index';
import { checkPython, describe, explainTraceback } from './pyerrors';

const HEAD = 'from microbit import *\n';
const check = (body: string) => checkPython(HEAD + body);

group('checks before running (PY-4)', () => {
  it('passes every program the blocks write, samples and lesson starters alike', () => {
    for (const program of Object.values(SAMPLES)) {
      const problem = checkPython(toPython(program as Program));
      expect(problem?.tip ? null : problem).toBeNull();
    }
    const lessons = join(__dirname, '../../../../content/lessons');
    for (const lesson of readdirSync(lessons)) {
      const folder = join(lessons, lesson, 'programs');
      if (!existsSync(folder)) continue;
      const files = readdirSync(folder);
      for (const file of files.filter((f) => f.endsWith('.rfa.json'))) {
        const saved = JSON.parse(readFileSync(join(lessons, lesson, 'programs', file), 'utf8')) as {
          program: unknown;
          python?: string;
        };
        const python = saved.python ?? toPython(parseProgram(saved.program));
        const problem = checkPython(python);
        expect(problem?.tip ? null : problem, `${lesson}/${file}`).toBeNull();
      }
    }
  });

  it('passes ordinary typed programs', () => {
    expect(
      check(
        [
          'import music',
          'import rfa_robot',
          'count = 0',
          'def add(n, step=1):',
          '    return n + step',
          'while True:',
          '    if button_a.was_pressed() and count >= 0:',
          '        count = add(count)',
          '        display.scroll(str(count), wait=False)',
          '    elif count == 3:',
          '        music.play(music.BA_DING)',
          '    else:',
          '        rfa_robot.motor("left", 50)',
          '    items = [1, 2,',
          '             3]',
          '    sleep(20)  # a comment with ( and "'
        ].join('\n')
      )
    ).toBeNull();
  });

  it('finds quotes and brackets', () => {
    expect(check('display.scroll("hi)\n')).toEqual({ line: 2, kind: 'unclosed_string' });
    expect(check('display.scroll("hi"\nsleep(1)\n')).toEqual({
      line: 2,
      kind: 'unclosed_bracket',
      word: ')'
    });
    expect(check('sleep(1))\n')).toEqual({ line: 2, kind: 'extra_bracket', word: ')' });
    expect(check('x = [1, 2)\n')).toEqual({ line: 2, kind: 'wrong_bracket', word: ']' });
    expect(check('"""a long\nnote\n')).toEqual({ line: 2, kind: 'unclosed_string' });
  });

  it('finds colons, = and else if', () => {
    expect(check('while True\n    sleep(1)\n')).toEqual({ line: 2, kind: 'missing_colon' });
    expect(check('x = 1\nif x = 1:\n    sleep(1)\n')).toEqual({ line: 3, kind: 'single_equals' });
    expect(check('x = 1\nif x == 1:\n    pass\nelse if x:\n    pass\n')).toEqual({
      line: 5,
      kind: 'else_if'
    });
    expect(check('x = 1\nif x <= 1 or x != 2:\n    pass\n')).toBeNull();
  });

  it('finds indents', () => {
    expect(check('while True:\nsleep(1)\n')).toEqual({ line: 3, kind: 'expected_indent' });
    expect(check('sleep(1)\n    sleep(1)\n')).toEqual({ line: 3, kind: 'unexpected_indent' });
    expect(check('while True:\n    if 1:\n        pass\n  sleep(1)\n')).toEqual({
      line: 5,
      kind: 'unindent_mismatch'
    });
    expect(check('while True:\n\tsleep(1)\n    sleep(1)\n')).toEqual({ line: 4, kind: 'tabs' });
    expect(check('while True:\n')).toEqual({ line: 2, kind: 'expected_indent' });
  });

  it('finds wrong capitals and misspelt names, with the right name', () => {
    expect(check('While True:\n    sleep(1)\n')).toEqual({
      line: 2,
      kind: 'wrong_case',
      word: 'while'
    });
    expect(check('while true:\n    sleep(1)\n')).toEqual({
      line: 2,
      kind: 'wrong_case',
      word: 'True'
    });
    expect(check('Display.show(1)\n')).toEqual({ line: 2, kind: 'wrong_case', word: 'display' });
    expect(check('display.scrol("hi")\n')).toEqual({
      line: 2,
      kind: 'misspelt_name',
      word: 'display.scroll'
    });
    expect(check('dispaly.show(1)\n')).toEqual({ line: 2, kind: 'misspelt_name', word: 'display' });
    expect(check('speed = 3\nsleep(sped)\n')).toEqual({
      line: 3,
      kind: 'misspelt_name',
      word: 'speed'
    });
    // Names it can't place are left for the micro:bit to report.
    expect(check('sleep(zzz)\n')).toBeNull();
  });

  it('finds missing imports, missing brackets, and gives the loop tip', () => {
    expect(checkPython('display.show(1)\n')).toEqual({
      line: 1,
      kind: 'missing_import',
      word: 'microbit'
    });
    expect(check('music.play(music.BA_DING)\n')).toEqual({
      line: 2,
      kind: 'missing_import',
      word: 'music'
    });
    expect(check('display.clear\n')).toEqual({
      line: 2,
      kind: 'missing_brackets',
      word: 'display.clear'
    });
    expect(check('if button_a.is_pressed():\n    display.show(1)\n')).toEqual({
      line: 2,
      kind: 'no_loop',
      tip: true
    });
  });
});

group('errors from the micro:bit', () => {
  it('turns a traceback into a friendly kind on its line', () => {
    const tb = (error: string) =>
      `hello\nTraceback (most recent call last):\n  File "main.py", line 4, in <module>\n${error}\n`;
    expect(explainTraceback('all fine')).toBeNull();
    expect(explainTraceback(tb("NameError: name 'spped' isn't defined"))).toEqual({
      line: 4,
      kind: 'unknown_name',
      word: 'spped'
    });
    expect(
      explainTraceback(tb("AttributeError: 'MicroBitDisplay' object has no attribute 'scrol'"))
    ).toEqual({ line: 4, kind: 'unknown_name', word: 'scrol' });
    expect(explainTraceback(tb("TypeError: can't convert 'int' object to str implicitly"))).toEqual(
      { line: 4, kind: 'number_text' }
    );
    expect(explainTraceback(tb('ZeroDivisionError: divide by zero'))?.kind).toBe('divide_zero');
    expect(explainTraceback(tb('IndentationError: unexpected indent'))?.kind).toBe(
      'unexpected_indent'
    );
    expect(explainTraceback(tb('MemoryError: memory allocation failed'))?.kind).toBe('memory');
    expect(explainTraceback(tb('OSError: 5'))).toEqual({ line: 4, kind: 'other', word: 'OSError' });
  });

  it('says it in words, with the line first', () => {
    const t = (key: string) =>
      ({
        code_err_line: 'Line {n}:',
        code_err_misspelt_name: 'Did you mean {n}?'
      })[key] ?? key;
    expect(describe({ line: 3, kind: 'misspelt_name', word: 'display' }, t)).toBe(
      'Line 3: Did you mean display?'
    );
  });
});
