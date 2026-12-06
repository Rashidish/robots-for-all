import { describe, expect, it } from 'vitest';
import { allocationFrom, readTasks, saveTasks, type TaskCopy, taskState } from './tasks';

const A = '0b7f0d3c-5d1e-4c55-9a43-6f1c2c0a9e10';
const task: TaskCopy = {
  allocation_id: A,
  school: 'Sunrise Primary',
  title: 'Crank rhino build',
  due_at: '2026-12-10T21:59:59Z',
  evidence: { code: 'off', photos: { min: 1, max: 2 }, notes: 'required', answer_sheet: 'off' },
  lesson_id: 'p1-crank-01',
  handed_in_version: null,
  late: null,
  locked: null,
  reopened: null
};

describe('school tasks on the phone (SUB-3b2)', () => {
  it('keeps a short copy per learner, without the brief or partners', () => {
    const box = new Map<string, string>();
    const storage = {
      getItem: (k: string) => box.get(k) ?? null,
      setItem: (k: string, v: string) => void box.set(k, v)
    };
    saveTasks(storage, 'l1', [{ ...task, brief: 'Build…', partners: ['Sipho'] } as TaskCopy]);
    expect(readTasks(storage, 'l1')).toEqual([task]);
    expect([...box.values()].join()).not.toMatch(/Build…|Sipho/);
    expect(readTasks(storage, 'l2')).toEqual([]);
    expect(readTasks(undefined, 'l1')).toEqual([]);
  });

  it('reads the allocation from the address', () => {
    expect(allocationFrom(`#a=${A}`)).toBe(A);
    expect(allocationFrom('#a=nope')).toBeNull();
    expect(allocationFrom('')).toBeNull();
  });

  it('is open before the due date, late after it, closed once handed in, checked when locked', () => {
    const before = Date.parse('2026-12-09T08:00:00Z');
    const after = Date.parse('2026-12-11T08:00:00Z');
    expect(taskState(task, before)).toBe('open');
    expect(taskState(task, after)).toBe('late');
    expect(taskState({ ...task, handed_in_version: 1 }, before)).toBe('open');
    expect(taskState({ ...task, handed_in_version: 1 }, after)).toBe('closed');
    expect(taskState({ ...task, handed_in_version: 1, locked: true }, before)).toBe('checked');
    // A second opportunity after the check: a new due date, open again.
    expect(
      taskState(
        {
          ...task,
          handed_in_version: 1,
          locked: true,
          reopened: true,
          due_at: '2026-12-15T21:59:59Z'
        },
        after
      )
    ).toBe('open');
  });
});
