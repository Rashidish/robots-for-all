import { describe, expect, it } from 'vitest';
import { boardView, readBoardRows, readMyWall } from './wall';

const CLS = '00000000-0000-4000-8000-0000000000aa';
const row = (place: number | null, n: number, stars: number, me = false, taking = 12) => ({
  place,
  adjective: 'swift',
  animal: 'rhino',
  number: n,
  stars,
  me,
  taking_part: taking
});

describe('readMyWall', () => {
  it('keeps good boards and leaves out anything odd', () => {
    expect(
      readMyWall({
        learner: true,
        name: { adjective: 'brave', animal: 'kudu', number: 7 },
        hidden: false,
        boards: [
          { class: CLS, name: 'Grade 5A', who: 'class', staff: false },
          { class: 'not-a-uuid', name: 'X', who: 'class', staff: false },
          { class: CLS, name: 'Y', who: 'everyone', staff: true }
        ]
      })
    ).toEqual({
      learner: true,
      name: { adjective: 'brave', animal: 'kudu', number: 7 },
      hidden: false,
      boards: [{ class: CLS, name: 'Grade 5A', who: 'class', staff: false }]
    });
    expect(readMyWall(null)).toBeNull();
    expect(readMyWall({ learner: true })).toBeNull();
  });
});

describe('boardView (NG-35, NG-38)', () => {
  it('shows places with 10 or more, your row marked, in place order', () => {
    const v = boardView(readBoardRows([row(2, 2, 8), row(1, 1, 9), row(5, 3, 4, true)]));
    expect(v.ranked).toBe(true);
    expect(v.takingPart).toBe(12);
    expect(v.rows.map((r) => [r.place, r.me])).toEqual([
      [1, false],
      [2, false],
      [5, true]
    ]);
    expect(v.mine).toBe(4);
  });

  it('under 10 shows no rows, only how many take part and your own stars', () => {
    const v = boardView(readBoardRows([{ ...row(null, 3, 4, true, 6) }]));
    expect(v).toEqual({ ranked: false, takingPart: 6, rows: [], mine: 4 });
    const none = boardView(
      readBoardRows([
        {
          place: null,
          adjective: null,
          animal: null,
          number: null,
          stars: null,
          me: false,
          taking_part: 3
        }
      ])
    );
    expect(none).toEqual({ ranked: false, takingPart: 3, rows: [], mine: null });
  });

  it('leaves out a row whose name is not from the list (unless it is yours)', () => {
    const v = boardView(readBoardRows([{ ...row(1, 1, 9), adjective: 'thabo' }, row(2, 2, 3)]));
    expect(v.rows.map((r) => r.place)).toEqual([2]);
  });
});
