import { describe, expect, it } from 'vitest';
import {
  blankScores,
  enqueue,
  type MarkSave,
  previewPercent,
  readQueue,
  scoreProblems,
  scoringOf,
  sendQueue,
  writeQueue
} from './markbook';

const LIB = [
  {
    id: 'robotics-project',
    kind: 'rubric' as const,
    criteria: [
      { name: 'Design', levels: ['a', 'b', 'c', 'd'] },
      { name: 'Build', levels: ['a', 'b', 'c', 'd'] }
    ]
  }
];
const base = {
  title: 'Crank rhino',
  marks: null,
  rubric_id: null,
  school_rubric_kind: null,
  school_criteria: null
};
const save = (over: Partial<MarkSave> = {}): MarkSave => ({
  allocation: 'a1',
  learner: 'l1',
  base: 0,
  status: 'marked',
  scores: { kind: 'marks', marks: [10] },
  reason: null,
  feedback: '',
  marked_at: '2026-12-06T08:00:00Z',
  ...over
});

describe('how a task is marked (ASM-5c1)', () => {
  it('uses the school rubric, then the library rubric, then the total marks', () => {
    expect(scoringOf({ ...base, marks: 20 }, LIB)).toEqual({ kind: 'marks', total: 20 });
    expect(scoringOf({ ...base, rubric_id: 'robotics-project' }, LIB)).toMatchObject({
      kind: 'rubric'
    });
    expect(scoringOf({ ...base, rubric_id: 'gone' }, LIB)).toBeNull();
    expect(
      scoringOf(
        {
          ...base,
          school_rubric_kind: 'checklist',
          school_criteria: [
            { name: 'Builds', levels: [] },
            { name: 'Tests', levels: [] }
          ]
        },
        LIB
      )
    ).toMatchObject({ kind: 'checklist' });
  });

  it('shows the engine’s % once the scores are complete, and says what is wrong', () => {
    const marks = { kind: 'marks' as const, total: 20 };
    expect(previewPercent(marks, { kind: 'marks', marks: [12, 3.5] })).toBe(78);
    expect(scoreProblems(marks, { kind: 'marks', marks: [15, 6] })).toEqual(['task_mark_too_many']);
    expect(previewPercent(marks, { kind: 'marks', marks: [-1] })).toBeNull();
    const rubric = { kind: 'rubric' as const, criteria: LIB[0]?.criteria ?? [] };
    expect(blankScores(rubric)).toEqual({ kind: 'rubric', levels: [0, 0] });
    expect(scoreProblems(rubric, blankScores(rubric))).toEqual(['task_mark_every_level']);
    expect(previewPercent(rubric, { kind: 'rubric', levels: [4, 3] })).toBe(88);
    const list = { kind: 'checklist' as const, criteria: rubric.criteria };
    expect(previewPercent(list, { kind: 'checklist', seen: [true, false] })).toBe(50);
  });
});

describe('the queue of saves on the phone', () => {
  it('keeps one save per learner and task, on the server version it started from', () => {
    let q = enqueue([], save({ base: 2 }));
    q = enqueue(q, save({ base: 3, scores: { kind: 'marks', marks: [12] } }));
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ base: 2, scores: { marks: [12] } });
    const box = new Map<string, string>();
    const st = {
      getItem: (k: string) => box.get(k) ?? null,
      setItem: (k: string, v: string) => void box.set(k, v),
      removeItem: (k: string) => void box.delete(k)
    };
    writeQueue(st, 'u1', q);
    expect(readQueue(st, 'u1')).toEqual(q);
    writeQueue(st, 'u1', []);
    expect(box.size).toBe(0);
  });

  it('sends in order; a newer mark elsewhere is kept as a conflict; offline keeps the rest', async () => {
    const calls: unknown[] = [];
    const rpc = async (_fn: string, args: Record<string, unknown>) => {
      calls.push(args);
      if (args['p_learner'] === 'l2')
        throw new Error('changed: someone saved a newer mark for this learner');
      if (args['p_learner'] === 'l3') throw new TypeError('Failed to fetch');
      return [{ version: 1 }];
    };
    const q = [save(), save({ learner: 'l2' }), save({ learner: 'l3' }), save({ learner: 'l4' })];
    const r = await sendQueue(rpc, q);
    expect(r.sent).toBe(1);
    expect(r.left.map((s) => [s.learner, s.conflict ?? false])).toEqual([
      ['l2', true],
      ['l3', false],
      ['l4', false]
    ]);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({ p_base: 0, p_feedback: null, p_status: 'marked' });
    // A conflict waits for the teacher; it is not sent again.
    const again = await sendQueue(async () => [{ version: 1 }], r.left);
    expect(again.left.map((s) => s.learner)).toEqual(['l2']);
  });

  it('keeps a save the database refuses for a reason the teacher must fix, with the reason', async () => {
    const r = await sendQueue(async () => {
      throw new Error('authenticate the hand-in before marking it');
    }, [save()]);
    expect(r).toMatchObject({ sent: 0, problems: ['authenticate the hand-in before marking it'] });
    expect(r.left).toHaveLength(1);
  });
});
