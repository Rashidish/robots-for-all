import { describe, expect, it } from 'vitest';
import {
  estimateSheets,
  pdfPages,
  type PrintEvent,
  QUEUE_MAX,
  queuePrint,
  readQueue,
  sendQueue,
  today,
  whoHint
} from './prints';
import {
  readSchoolQueue,
  SCHOOL_QUEUE_KEY,
  type SchoolPrint,
  sendSchoolQueue
} from './school-prints';
import { taughtArgs, taughtProblems, type Taught } from './taught';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
};
const ev = (item = 'p1-crank-01'): PrintEvent => ({
  item,
  kind: 'handbook',
  language: 'en',
  grades: [3, 4],
  day: '2026-12-02'
});

describe('print counter', () => {
  it('queues on the device, keeping the newest', () => {
    const s = memory();
    for (let i = 0; i < QUEUE_MAX + 5; i++) queuePrint(s, ev(`l-${i}`));
    const q = readQueue(s);
    expect(q).toHaveLength(QUEUE_MAX);
    expect(q[0]?.item).toBe('l-5');
  });

  it('sends in batches of 20, signed out, and keeps what failed', async () => {
    const s = memory();
    for (let i = 0; i < 25; i++) queuePrint(s, ev());
    s.setItem('rfa-session', '{"accessToken":"secret"}');
    const calls: RequestInit[] = [];
    let fail = false;
    const post = (async (_url: string, init: RequestInit) => {
      calls.push(init);
      return { ok: !fail } as Response;
    }) as typeof fetch;
    fail = true;
    expect(await sendQueue(s, post)).toBe(0);
    expect(readQueue(s)).toHaveLength(25);
    fail = false;
    expect(await sendQueue(s, post)).toBe(25);
    expect(readQueue(s)).toEqual([]);
    const body = JSON.parse(String(calls[1]?.body)) as { p_events: unknown[]; p_who: string };
    expect(body.p_events).toHaveLength(20);
    expect(body.p_who).toBe('adult');
    // Never the session: no Authorization header, no cookies.
    expect(JSON.stringify(calls)).not.toMatch(/secret|authorization/i);
    expect(calls.every((c) => c.credentials === 'omit')).toBe(true);
  });

  it('hints only learner or adult', () => {
    const s = memory();
    expect(whoHint(s)).toBeNull();
    s.setItem('rfa-session', 'x');
    expect(whoHint(s)).toBe('adult');
    // The learner on the phone now lives in the tab's session storage.
    const tab = memory();
    tab.setItem('rfa-learner-now', '{"id":"l1"}');
    expect(whoHint(s, tab)).toBe('learner');
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('I taught this', () => {
  const t: Taught = {
    lesson: 'p1-crank-01',
    learners: 26,
    on: '2026-12-02',
    grade: 4,
    province: 'Limpopo',
    girls: 14,
    boys: 12,
    signedIn: false
  };
  it('checks the numbers', () => {
    expect(taughtProblems(t)).toEqual([]);
    expect(taughtProblems({ ...t, girls: 20 })).toEqual(['taught_too_many']);
    expect(taughtProblems({ ...t, learners: 0 })).toEqual(['taught_error']);
    expect(taughtProblems({ ...t, learners: 2.5 })).toEqual(['taught_error']);
  });
  it('a signed-in teacher never sends girls and boys', () => {
    expect(taughtArgs(t)).toMatchObject({ p_girls: 14, p_boys: 12, p_grade: 4 });
    expect(taughtArgs({ ...t, signedIn: true })).toMatchObject({ p_girls: null, p_boys: null });
  });
});

describe('paper used (paper use PU-1)', () => {
  it('estimates sheets from text and pictures, 1 to 200', () => {
    expect(estimateSheets(0)).toBe(1);
    expect(estimateSheets(2800)).toBe(1);
    expect(estimateSheets(2801)).toBe(2);
    expect(estimateSheets(5000, 4)).toBe(3);
    expect(estimateSheets(10_000_000)).toBe(200);
  });

  it('reads the pages of a PDF', () => {
    const pdf = (s: string) => new TextEncoder().encode(s);
    expect(pdfPages(pdf('<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>'))).toBe(2);
    expect(pdfPages(pdf('<< /Type /Page >> << /Type /Page >> << /Type /Page >>'))).toBe(3);
    expect(pdfPages(pdf('compressed, nothing readable'))).toBe(1);
  });

  it('sends school prints one school or class at a time; failures wait', async () => {
    const store = memory();
    const p = (kind: SchoolPrint['kind'], where: Partial<SchoolPrint>): SchoolPrint => ({
      item: 'formal-task',
      kind,
      language: 'en',
      grades: [4],
      day: '2026-12-06',
      sheets: 2,
      copies: 30,
      ...where
    });
    store.setItem(
      SCHOOL_QUEUE_KEY,
      JSON.stringify([
        p('task_brief', { org: 'o1' }),
        p('teacher_file', { class: 'c1' }),
        p('task_staff', { org: 'o1' })
      ])
    );
    const calls: Record<string, unknown>[] = [];
    let fail = true;
    const rpc = (_fn: string, args: Record<string, unknown>) => {
      calls.push(args);
      return fail ? Promise.reject(new Error('offline')) : Promise.resolve(1);
    };
    expect(await sendSchoolQueue(rpc, store)).toBe(0);
    expect(readSchoolQueue(store)).toHaveLength(3);
    fail = false;
    calls.length = 0;
    expect(await sendSchoolQueue(rpc, store)).toBe(3);
    expect(readSchoolQueue(store)).toEqual([]);
    expect(
      calls.map((c) => [c['p_org'], c['p_class'], (c['p_events'] as unknown[]).length])
    ).toEqual([
      ['o1', null, 2],
      [null, 'c1', 1]
    ]);
    // Where it was printed goes in the arguments, not in each event.
    expect(JSON.stringify(calls[0]?.['p_events'])).not.toContain('o1');
  });
});
