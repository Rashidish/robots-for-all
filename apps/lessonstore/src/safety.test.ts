import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { safetyProblems, wordProblems } from './safety';

const lesson = (over: Record<string, unknown> = {}) => ({
  title: 'Waving rhino',
  history: 'Cranks turned water wheels long ago.',
  outcomes: ['Explain what a crank does', 'Build a crank'],
  concepts: ['crank'],
  parts: [{ item: 'cardboard', part: 'cardboard-thick' }],
  safety: { adult_help: false, notes: ['Never use coin or button cells, lithium packs or mains'] },
  assessment: ['I can turn a crank', 'I can explain it', 'I can build it'],
  ...over
});

describe('foundation lesson safety checks (FO-16)', () => {
  it('passes a safe lesson', () => {
    expect(safetyProblems(lesson(), '## Predict\nWhat will turn?')).toEqual([]);
  });

  it('refuses coin cells, mains and fire in the text', () => {
    expect(safetyProblems(lesson(), 'Use a CR2032 coin cell.').join()).toMatch(/coin cell/);
    expect(safetyProblems(lesson(), 'Plug it into the wall socket.').join()).toMatch(/mains/);
    expect(safetyProblems(lesson(), 'Light a candle under it.').join()).toMatch(/fire/);
  });

  it('allows warnings', () => {
    expect(safetyProblems(lesson(), 'Keep the foil away from mains sockets.')).toEqual([]);
    expect(safetyProblems(lesson(), 'Never use a coin cell.')).toEqual([]);
  });

  it('allows blades only with an adult', () => {
    expect(safetyProblems(lesson(), 'Cut the card with a craft knife.').join()).toMatch(/blades/);
    expect(safetyProblems(lesson(), 'An adult cuts the card with a craft knife.')).toEqual([]);
    const adult = lesson({ safety: { adult_help: true, notes: ['An adult does the cutting'] } });
    expect(safetyProblems(adult, 'Cut the card with a craft knife.')).toEqual([]);
  });

  it('refuses anything over 6 V', () => {
    expect(safetyProblems(lesson(), 'Use a 9 V battery.').join()).toMatch(/voltage/);
    expect(safetyProblems(lesson(), 'Use 12 volts.').join()).toMatch(/voltage/);
    expect(safetyProblems(lesson(), 'Two AA cells give 3 V.')).toEqual([]);
    // A part's rating range is fine while its low end is safe.
    expect(safetyProblems(lesson(), 'The motor is rated 2.5–12 V.')).toEqual([]);
  });

  it('refuses parts that are not in our catalogue or are not safe to share', () => {
    const odd = lesson({ parts: [{ item: 'thing', part: 'no-such-part' }] });
    expect(safetyProblems(odd, '## Predict').join()).toMatch(/not in our parts catalogue/);
  });

  it('allows links only to our own site', () => {
    expect(wordProblems(['See [gears](/machines/gear/).'], false)).toEqual([]);
    expect(wordProblems(['See [this](https://example.com).'], false).join()).toMatch(/our site/);
    expect(wordProblems(['Go to www.example.com now'], false).join()).toMatch(/our site/);
    expect(wordProblems(['A [trick](javascript:alert(1))'], false).join()).toMatch(/our site/);
  });

  it('every one of our own lessons passes the same checks', () => {
    const dir = 'content/lessons';
    const failing: string[] = [];
    for (const id of readdirSync(dir)) {
      const file = `${dir}/${id}/index.md`;
      if (!existsSync(file)) continue;
      const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(file, 'utf8'));
      if (!m) continue;
      const problems = safetyProblems(parse(m[1] ?? ''), m[2] ?? '');
      if (problems.length) failing.push(`${id}: ${problems.join('; ')}`);
    }
    expect(failing).toEqual([]);
  });
});
