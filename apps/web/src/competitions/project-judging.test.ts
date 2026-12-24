import { describe, expect, it, vi } from 'vitest';
import type { Exhibition, Stand } from './exhibition';
import {
  dropStandScore,
  judgeable,
  judgeForm,
  keepExhibition,
  keepStandScore,
  keptExhibition,
  sendStandScores,
  standScore,
  standState,
  waitingStandScores
} from './project-judging';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
}
const stand = (o: Partial<Stand> = {}): Stand => ({
  id: 's1',
  name: 'Solar oven',
  place: 'Hall A, table 3',
  about: null,
  team_id: null,
  team: null,
  mark: 22,
  judges: 2,
  votes: 4,
  final: 71.25,
  band: 'silver',
  my_scores: null,
  ...o
});
const criteria = [
  { id: 'c1', name: 'Method', max_points: 10, weight: 75 },
  { id: 'c2', name: 'Poster', max_points: 20, weight: 25 }
];
const ex = (o: Partial<Exhibition> = {}): Exhibition => ({
  id: 'e1',
  name: 'School Science Fair',
  on: true,
  can_edit: false,
  can_judge: true,
  voting_open: false,
  published: false,
  bands_on: true,
  bands: [],
  bands_only: false,
  rubric_on: true,
  rubric_mode: 'average',
  locked: false,
  criteria,
  stands: [stand(), stand({ id: 's2', name: 'Water filter' })],
  teams: [{ id: 't1', name: 'Bolts' }],
  ...o
});
function make(competition: string, sid: string, form: Record<string, number>) {
  const s = standScore(competition, sid, form, criteria);
  if (!s) throw new Error('bad score');
  return s;
}
const ok = () => new Response('null', { status: 200 });

describe('project judging in the judge app (EV-88, EV-SF-b2)', () => {
  it('judges score only while the exhibition is on, unpublished and unlocked', () => {
    expect(judgeable(ex())).toBe(true);
    expect(judgeable(null)).toBe(false);
    expect(judgeable(ex({ can_judge: false }))).toBe(false);
    expect(judgeable(ex({ on: false }))).toBe(false);
    expect(judgeable(ex({ locked: true }))).toBe(false);
    expect(judgeable(ex({ published: true }))).toBe(false);
    expect(judgeable(ex({ criteria: [] }))).toBe(false);
  });

  it('keeps the projects and rubric on the phone without marks, votes or teams', () => {
    const store = memory();
    keepExhibition(store, ex());
    const kept = keptExhibition(store, 'e1');
    expect(kept?.criteria).toEqual(criteria);
    expect(kept?.stands.map((s) => [s.name, s.place])).toEqual([
      ['Solar oven', 'Hall A, table 3'],
      ['Water filter', 'Hall A, table 3']
    ]);
    expect(kept?.stands.every((s) => s.mark === null && s.votes === null && s.band === null)).toBe(
      true
    );
    expect(kept?.teams).toEqual([]);
    expect(keptExhibition(store, 'other')).toBeNull();
  });

  it('makes a score from the form, refusing one out of range or empty', () => {
    const at = new Date('2026-12-24T09:00:00Z');
    expect(standScore('e1', 's1', { c1: 7, c2: '15' }, criteria, at)).toEqual({
      competition: 'e1',
      stand: 's1',
      scores: { c1: 7, c2: 15 },
      judged_at: '2026-12-24T09:00:00.000Z'
    });
    expect(standScore('e1', 's1', { c1: 11 }, criteria, at)).toBeNull();
    expect(standScore('e1', 's1', { c1: '', c2: '' }, criteria, at)).toBeNull();
  });

  it('a newer save replaces the one still waiting; the form shows it first', () => {
    const store = memory();
    keepStandScore(store, make('e1', 's1', { c1: 5 }));
    keepStandScore(store, make('e1', 's1', { c1: 8, c2: 12 }));
    keepStandScore(store, make('e2', 's9', { c1: 1 }));
    const waiting = waitingStandScores(store, 'e1');
    expect(waiting.map((w) => w.scores)).toEqual([{ c1: 8, c2: 12 }]);
    expect(judgeForm(stand({ my_scores: { c1: 2 } }), criteria, waiting)).toEqual({
      c1: '8',
      c2: '12'
    });
    expect(judgeForm(stand({ my_scores: { c1: 2 } }), criteria, [])).toEqual({ c1: '2', c2: '' });
    expect(standState(stand(), waiting)).toBe('waiting');
    expect(standState(stand({ id: 's2', my_scores: { c1: 3 } }), waiting)).toBe('scored');
    expect(standState(stand({ id: 's2' }), waiting)).toBe('none');
    dropStandScore(store, 's1');
    expect(waitingStandScores(store, 'e1')).toEqual([]);
    expect(waitingStandScores(store, 'e2')).toHaveLength(1);
  });

  it('sends each project to score_stand and keeps it as the judge’s own', async () => {
    const store = memory();
    keepExhibition(store, ex());
    keepStandScore(store, make('e1', 's1', { c1: 8 }));
    keepStandScore(store, make('e1', 's2', { c2: 20 }));
    const doFetch = vi.fn(async () => ok());
    expect(await sendStandScores(store, 'e1', 'tok', doFetch)).toEqual({ sent: 2, left: 0 });
    const [url, init] = doFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/db/rest/v1/rpc/score_stand');
    expect(JSON.parse(String(init.body))).toEqual({ p_stand: 's1', p_scores: { c1: 8 } });
    expect((init.headers as Record<string, string>)['authorization']).toBe('Bearer tok');
    expect(keptExhibition(store, 'e1')?.stands.map((s) => s.my_scores)).toEqual([
      { c1: 8 },
      { c2: 20 }
    ]);
  });

  it('offline, scores wait; a refused one keeps its reason and is not sent again', async () => {
    const store = memory();
    keepStandScore(store, make('e1', 's1', { c1: 8 }));
    const offline = vi.fn(async () => {
      throw new TypeError('offline');
    });
    expect(await sendStandScores(store, 'e1', 'tok', offline)).toEqual({ sent: 0, left: 1 });
    const busy = vi.fn(async () => new Response('{}', { status: 503 }));
    expect(await sendStandScores(store, 'e1', 'tok', busy)).toEqual({ sent: 0, left: 1 });
    const refused = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'the results are locked' }), { status: 400 })
    );
    expect(await sendStandScores(store, 'e1', 'tok', refused)).toEqual({ sent: 0, left: 1 });
    expect(waitingStandScores(store, 'e1')[0]?.problem).toBe('the results are locked');
    const again = vi.fn(async () => ok());
    expect(await sendStandScores(store, 'e1', 'tok', again)).toEqual({ sent: 0, left: 1 });
    expect(again).not.toHaveBeenCalled();
    // Saving it again clears the reason, so it is sent.
    keepStandScore(store, make('e1', 's1', { c1: 9 }));
    expect(await sendStandScores(store, 'e1', 'tok', again)).toEqual({ sent: 1, left: 0 });
  });

  it('stops when signed out, keeping everything', async () => {
    const store = memory();
    keepStandScore(store, make('e1', 's1', { c1: 8 }));
    const out = vi.fn(async () => new Response('{}', { status: 401 }));
    expect(await sendStandScores(store, 'e1', 'tok', out)).toEqual({
      sent: 0,
      left: 1,
      signedOut: true
    });
  });
});
