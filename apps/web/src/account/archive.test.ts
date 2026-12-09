import { describe, expect, it } from 'vitest';
import { archiveCsv, csvCell, firstDeletion, type ArchiveRow } from './archive';

const row = (over: Partial<ArchiveRow> = {}): ArchiveRow => ({
  task: 'Crank rhino build',
  class: 'Grade 5A',
  due_at: '2021-03-01T10:00:00Z',
  delete_after: '2026-05-30',
  learner_id: 'RFA-V0GK-G2VX-4',
  status: 'marked',
  percent: '85.5000',
  marked_at: '2021-03-05T09:00:00Z',
  hand_in_locked: true,
  ...over
});

describe('the formal records archive (ASM-6e2b)', () => {
  it('writes one line per learner per task by Learner ID', () => {
    const csv = archiveCsv([
      row(),
      row({
        learner_id: 'RFA-AAAA-BBBB-1',
        status: 'excused',
        percent: null,
        marked_at: null,
        hand_in_locked: false
      })
    ]);
    expect(csv.split('\n')).toEqual([
      'learner_id,task,class,due_date,status,percent,marked_date,locked_hand_in,deleted_after',
      'RFA-V0GK-G2VX-4,Crank rhino build,Grade 5A,2021-03-01,marked,85.5,2021-03-05,yes,2026-05-30',
      'RFA-AAAA-BBBB-1,Crank rhino build,Grade 5A,2021-03-01,excused,,,no,2026-05-30',
      ''
    ]);
  });

  it('quotes commas and quotes, and keeps formulas as text', () => {
    expect(csvCell('Gears, levers')).toBe('"Gears, levers"');
    expect(csvCell('The "rhino"')).toBe('"The ""rhino"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });

  it('finds the earliest deletion date', () => {
    expect(firstDeletion([])).toBeNull();
    expect(firstDeletion([row(), row({ delete_after: '2026-04-01' })])).toBe('2026-04-01');
  });
});
