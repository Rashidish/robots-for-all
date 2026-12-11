import { describe, expect, it } from 'vitest';
import {
  addable,
  bandGrades,
  capsCoverage,
  type IndexCode,
  type IndexLesson,
  missingLessons,
  move,
  type ProgrammeItem
} from './programmes';

const index: IndexLesson[] = [
  { id: 'p1-crank-01', title: 'Crank', phase: 1, grades: [4, 5], caps: ['AC.4.1'] },
  { id: 'p1-gear-01', title: 'Gears', phase: 1, grades: [5, 6], caps: ['AC.5.1', 'AC.4.1'] },
  { id: 'p2-mcu-01', title: 'Microcontroller basics', phase: 2, grades: [7], caps: [] }
];
const codes: IndexCode[] = [
  { code: 'AC.4.1', grades: [4], summary: 'Variables' },
  { code: 'AC.5.1', grades: [5], summary: 'Loops' },
  { code: 'AC.6.1', grades: [6], summary: 'Events' },
  { code: 'AC.7.1', grades: [7], summary: 'Sensors' }
];
const item = (lesson_id: string): ProgrammeItem => ({ lesson_id, slot: null, note: null });

describe('foundation programmes (FO-b1)', () => {
  it('reads grade bands, Grade R as 0', () => {
    expect(bandGrades('R-2')).toEqual([0, 1, 2]);
    expect(bandGrades('5-6')).toEqual([5, 6]);
    expect(bandGrades('mixed')).toHaveLength(13);
  });

  it('flags lessons that are no longer available (FO-9)', () => {
    expect(missingLessons([item('p1-crank-01'), item('p1-old-01')], index)).toEqual(['p1-old-01']);
  });

  it('moves a lesson up or down, never off the ends', () => {
    expect(move(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(move(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(move(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('shows CAPS coverage for the band: what is taught, and by which lessons, and what is open (FO-8)', () => {
    const c = capsCoverage([item('p1-crank-01'), item('p1-gear-01')], '5-6', index, codes);
    expect(c.covered).toEqual([{ code: codes[1], lessons: ['p1-gear-01'] }]);
    expect(c.open).toEqual([codes[2]]);
    const four = capsCoverage([item('p1-crank-01'), item('p1-gear-01')], '3-4', index, codes);
    expect(four.covered[0]?.lessons).toEqual(['p1-crank-01', 'p1-gear-01']);
  });

  it('offers lessons for the band that are not in the programme yet', () => {
    expect(addable([item('p1-crank-01')], '5-6', index).map((l) => l.id)).toEqual(['p1-gear-01']);
  });
});
