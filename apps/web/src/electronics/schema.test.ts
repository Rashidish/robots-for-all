import { describe, expect, it } from 'vitest';
import { gradeRange } from '../topics/schema';
import { electronicsSchema, safetyFirst, usedIn, volts } from './schema';

const valid = {
  id: 'battery-pack',
  title: 'Battery pack',
  family: 'power',
  grades: [4, 5, 6],
  card: 'Two AA batteries in a holder give the micro:bit 3 volts.',
  history: 'Alessandro Volta built the first battery in 1800.',
  picture_alt: 'A holder with two AA batteries and a plug on a short wire.',
  stand_ins: [{ item: 'the USB cable from a phone charger' }],
  real_part: '2 × AA battery holder with a JST plug',
  safety: { adult_help: false, notes: ['Never use coin or button cells'] },
  voltage: '3 V (2 × AA)',
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

const problems = (data: unknown) =>
  electronicsSchema.safeParse(data).error?.issues.map((i) => i.message) ?? [];

describe('electronics topics', () => {
  it('accepts a good topic', () => {
    expect(problems(valid)).toEqual([]);
  });

  it('reads the volts in a voltage', () => {
    expect(volts('3 V (2 × AA)')).toEqual([3]);
    expect(volts('3–6 V')).toEqual([3, 6]);
    expect(volts('4,5 V')).toEqual([4.5]);
    expect(volts('two batteries')).toEqual([]);
  });

  it('fails above 6 V, and without volts', () => {
    expect(problems({ ...valid, voltage: '9 V' })).toEqual([
      'battery-only, low voltage: at most 6 V'
    ]);
    expect(problems({ ...valid, voltage: '3–12 V' })).toEqual([
      'battery-only, low voltage: at most 6 V'
    ]);
    expect(problems({ ...valid, voltage: 'AA' })).toContain(
      'voltage names the volts, like "3 V (2 × AA)"'
    );
  });

  it('Power topics give their voltage; the safety box comes first for them', () => {
    const noVolts: Record<string, unknown> = { ...valid };
    delete noVolts['voltage'];
    expect(problems(noVolts)).toEqual([
      'Power topics give their voltage (shown in the safety box)'
    ]);
    expect(problems({ ...noVolts, family: 'senses' })).toEqual([]);
    expect(safetyFirst({ family: 'power', voltage: '3 V' })).toBe(true);
    expect(safetyFirst({ family: 'senses', voltage: '3 V' })).toBe(true);
    expect(safetyFirst({ family: 'senses', voltage: undefined })).toBe(false);
  });

  it('only knows the five families, and CAPS codes', () => {
    expect(problems({ ...valid, family: 'gears' }).length).toBe(1);
    expect(problems({ ...valid, caps: ['RS.4.1', 'RS4'] })).toEqual([
      'CAPS codes look like RS.4.1 (Grades 4–6) or R.3 (7–9)'
    ]);
  });

  it('reads CAPS codes with the grades', () => {
    expect(problems({ ...valid, grades: [6, 7], caps: ['RS.6.1', 'R.3', 'D.7'] })).toEqual([]);
    expect(problems({ ...valid, caps: ['R.3'] })).toEqual([
      'R.3 is a Senior Phase code (Grades 7–9): the topic has none of them'
    ]);
    expect(problems({ ...valid, caps: ['RS.6.1'] })).toEqual([]);
    expect(problems({ ...valid, grades: [4], caps: ['RS.6.1'] })).toEqual([
      'RS.6.1 is a Grade 6 code: add Grade 6 or remove it'
    ]);
    expect(problems({ ...valid, grades: [7], caps: ['R.8', 'D.11', 'AC.7.1'] }).length).toBe(3);
  });

  it('checks the board comparison', () => {
    const board = {
      id: 'microbit',
      name: 'BBC micro:bit',
      good_for: 'Learning to code',
      wireless: ['radio', 'Bluetooth'],
      power: '3 V (2 × AA) or USB',
      price_zar: '300–450',
      lessons: ['p2-mcu-01']
    };
    expect(problems({ ...valid, boards: [board] })).toEqual([]);
    expect(problems({ ...valid, boards: [{ ...board, price_zar: 'about R300' }] })).toEqual([
      'a rand amount or range like 300–450'
    ]);
  });

  it('lessons list their electronics; "Used in" is worked out', () => {
    expect(
      usedIn('led', [
        { id: 'p2-display-01', electronics: ['microcontroller', 'led'] },
        { id: 'p1-crank-01', electronics: [] }
      ]).map((l) => l.id)
    ).toEqual(['p2-display-01']);
  });

  it('shows grades as a short range', () => {
    expect(gradeRange([4, 5, 6, 7, 8, 9])).toBe('4–9');
    expect(gradeRange([6, 4, 5])).toBe('4–6');
    expect(gradeRange([4, 6])).toBe('4, 6');
    expect(gradeRange([7])).toBe('7');
  });

  it('every topic has one brief history fact (owner, 2026-11-29)', () => {
    const noFact: Record<string, unknown> = { ...valid };
    delete noFact['history'];
    expect(problems(noFact).length).toBe(1);
    expect(
      problems({ ...valid, history: Array.from({ length: 26 }, () => 'word').join(' ') })
    ).toEqual(['a history fact has at most 25 words']);
  });
});
