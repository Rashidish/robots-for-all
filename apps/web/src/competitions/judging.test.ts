import { describe, expect, it, vi } from 'vitest';
import {
  clock,
  dropScore,
  keepEvent,
  keepScore,
  keptEvent,
  nextRun,
  parseClock,
  rubricPoints,
  type Score,
  sendScores,
  timedTotal,
  waitingScores
} from './judging';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
}
const score = (o: Partial<Score> = {}): Score => ({
  id: 's1',
  competition: 'c1',
  team: 't1',
  run: 1,
  time_ms: 9000,
  judged_at: '2026-12-04T10:00:00Z',
  ...o
});

describe('judge app (CP-7)', () => {
  it('reads and writes times to the hundredth', () => {
    expect(clock(62350)).toBe('1:02.35');
    expect(parseClock('62.35')).toBe(62350);
    expect(parseClock('1:02.35')).toBe(62350);
    expect(parseClock('1:02')).toBe(62000);
    expect(parseClock('9,5')).toBe(9500);
    expect(parseClock('1:75')).toBeNull();
    expect(parseClock('soon')).toBeNull();
  });
  it('totals: penalties add 5 seconds; a showcase adds four criteria', () => {
    expect(timedTotal(9000, 2)).toBe(19000);
    expect(rubricPoints({ works: 5, design: 4, explain: 3, teamwork: 2 })).toBe(14);
  });
  it('numbers runs per team', () => {
    const saved = [score(), score({ id: 's2', run: 2 }), score({ id: 's3', team: 't2' })];
    expect(nextRun(saved, 't1')).toBe(3);
    expect(nextRun(saved, 't9')).toBe(1);
  });
  it('keeps the event and scores on the phone; a score saved again replaces itself', () => {
    const store = memory();
    keepEvent(store, {
      id: 'c1',
      name: 'Robot Race',
      format: 'robot_timed',
      opens_at: '',
      closes_at: '',
      two_judges: false,
      head: false,
      teams: []
    });
    expect(keptEvent(store, 'c1')?.name).toBe('Robot Race');
    keepScore(store, score());
    keepScore(store, score({ time_ms: 8000 }));
    expect(waitingScores(store)).toEqual([score({ time_ms: 8000 })]);
  });
});

describe('sending scores', () => {
  it('sends each score; sent scores leave the phone', async () => {
    const store = memory();
    keepScore(store, score());
    keepScore(store, score({ id: 's2', run: 2 }));
    const doFetch = vi.fn(async () => new Response('1', { status: 200 }));
    expect(await sendScores(store, 'tok', doFetch)).toEqual({ sent: 2, left: 0 });
    const [url, init] = doFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/db/rest/v1/rpc/save_judge_scores');
    expect(JSON.parse(String(init.body))).toEqual({ p_scores: [score()] });
    expect(waitingScores(store)).toEqual([]);
  });
  it('offline, the scores wait; a refused one keeps its reason and is not sent again', async () => {
    const store = memory();
    keepScore(store, score());
    const offline = vi.fn(async () => {
      throw new TypeError('offline');
    });
    expect(await sendScores(store, 'tok', offline)).toEqual({ sent: 0, left: 1 });
    const refused = vi.fn(
      async () => new Response(JSON.stringify({ message: 'outside the dates' }), { status: 400 })
    );
    expect(await sendScores(store, 'tok', refused)).toEqual({ sent: 0, left: 1 });
    expect(waitingScores(store)[0]?.problem).toBe('outside the dates');
    await sendScores(store, 'tok', refused);
    expect(refused).toHaveBeenCalledTimes(1);
    dropScore(store, 's1');
    expect(waitingScores(store)).toEqual([]);
  });
});
