import { describe, expect, it } from 'vitest';
import { clock, draftMonth, editorPages, fillFromCards, type LearnersCard, readForm } from './form';
import { blank, problems } from './issue';
import { SAMPLE } from './sample';

const roundTrip = (l = SAMPLE) => {
  const values = new Map(editorPages(l).flatMap((p) => p.fields.map((f) => [f.name, f.value])));
  return readForm((n) => values.get(n));
};

describe('the issue editor form (TB-10)', () => {
  it('gives back the same issue it was filled from', () => {
    expect(roundTrip()).toEqual(SAMPLE);
  });

  it('closes up empty rows and drops names learners were given', () => {
    const l = readForm(
      (n) =>
        ({
          'news.2.headline': 'Only one',
          'news.2.body': 'A line.',
          'maker.name': '',
          'coming.1.date': '2027-03-01',
          'coming.1.what': 'Rhino Run',
          'coming.1.ours': 'no'
        })[n]
    );
    expect(l.news).toHaveLength(1);
    expect(l.news[0]?.headline).toBe('Only one');
    expect(l.maker).toBeNull();
    expect(l.winners).toBeNull();
    expect(l.coming).toEqual([{ date: '2027-03-01', what: 'Rhino Run', ours: false }]);
    expect(roundTrip(blank())).toEqual(blank());
  });

  it('reads up to three named learners per story, by id only (TB-f2)', () => {
    const a = '66666666-6666-4666-8666-666666666666';
    const b = '77777777-7777-4777-8777-777777777777';
    const l = readForm(
      (n) =>
        ({
          'did.0.headline': 'A rhino that waves',
          'did.0.body': 'Sizwe Primary built it.',
          'did.0.learners.0': a,
          'did.0.learners.1': a,
          'did.0.learners.2': 'Thandi'
        })[n]
    );
    expect(l.did.items[0]?.learners).toEqual([a]);
    const item = {
      kicker: '',
      headline: 'A rhino',
      body: 'Built it.',
      source: '',
      learners: [a, b]
    };
    const field = editorPages({ ...l, did: { ...l.did, items: [item] } })
      .flatMap((p) => p.fields)
      .find((f) => f.name === 'did.0.learners');
    expect(field).toMatchObject({ kind: 'learners', value: `${a},${b}`, max: 3 });
  });

  it('names every slot with its limit, and the checks match the form', () => {
    const names = editorPages(SAMPLE).flatMap((p) => p.fields.map((f) => f.name));
    expect(new Set(names).size).toBe(names.length);
    expect(editorPages(SAMPLE)).toHaveLength(7);
    expect(problems(roundTrip())).toEqual([]);
  });
});

describe('Draft from this month (TB-10)', () => {
  const facts = {
    competitions: [
      { name: 'Rhino Run', opens_at: '2027-01-20T08:00:00Z', closes_at: '2027-02-20T18:00:00Z' },
      { name: 'Maze Day', opens_at: '2027-03-05T08:00:00Z', closes_at: '2027-03-06T18:00:00Z' }
    ],
    results: [
      {
        competition: 'Tunnel Dash',
        places: [
          { place: 1, kind: 'team' as const, name: 'Sparks', organisation: '[school]' },
          { place: 2, kind: 'learner' as const, name: 'zebra7', organisation: '[school B]' }
        ]
      }
    ]
  };
  const records = [
    {
      world: 'dark-tunnel',
      competition: 'Tunnel Dash',
      team: 'Sparks',
      school: null,
      time_ms: 6240,
      score: 50
    },
    {
      world: 'art-floor',
      competition: 'Art',
      team: null,
      school: '[school]',
      time_ms: null,
      score: 80
    }
  ];

  it('fills records, team winners and our competitions; keeps what marketing wrote', () => {
    const d = draftMonth(SAMPLE, facts, records, '2027-02-01');
    expect(d.cover).toEqual(SAMPLE.cover);
    expect(d.missions.find((m) => m.world === 'dark-tunnel')?.record).toBe('Sparks · 0:06.2');
    expect(d.missions.find((m) => m.world === 'art-floor')?.record).toBe(
      'a team from [school] · 80 points'
    );
    expect(d.winners?.places).toEqual([
      { team: 'Sparks', result: '' },
      { team: '[school B]', result: '' }
    ]);
    expect(JSON.stringify(d)).not.toContain('zebra7');
    expect(d.coming.filter((c) => c.ours).map((c) => [c.date, c.what])).toEqual([
      ['2027-02-20', 'Rhino Run'],
      ['2027-03-05', 'Maze Day']
    ]);
    expect(d.coming.length).toBeLessThanOrEqual(4);
  });

  it('writes times as minutes, seconds and tenths', () => {
    expect(clock(6240)).toBe('0:06.2');
    expect(clock(83450)).toBe('1:23.5');
  });
});

describe('Add child-safe cards (TB-6, TB-g)', () => {
  const card = (id: string, slot: LearnersCard['slot'], extra: Partial<LearnersCard> = {}) => ({
    id,
    slot,
    headline: `Headline ${id}`,
    lines: ` Lines for ${id}. `,
    place: 'Gqeberha',
    date: null,
    source: 'Science Trust',
    ...extra
  });

  it('fills empty rows in their slots, oldest first, as written', () => {
    const { learners, used } = fillFromCards(blank(), [
      card('a', 'news'),
      card('b', 'did', { place: null, source: null }),
      card('c', 'coming', { date: '2027-03-14' }),
      card('d', 'coming', { date: '2027-02-02' }),
      card('e', 'coming')
    ]);
    expect(used).toEqual(['a', 'b', 'c', 'd']);
    expect(learners.news).toEqual([
      { place: 'Gqeberha', headline: 'Headline a', body: 'Lines for a.', source: 'Science Trust' }
    ]);
    expect(learners.did.items).toEqual([
      { kicker: '', headline: 'Headline b', body: 'Lines for b.', source: '', learners: [] }
    ]);
    expect(learners.coming.map((c) => [c.date, c.ours])).toEqual([
      ['2027-02-02', false],
      ['2027-03-14', false]
    ]);
  });

  it('keeps what is typed, stops when the page is full and never adds a card twice', () => {
    const l = { ...SAMPLE, news: SAMPLE.news.slice(0, 3) };
    const { learners, used } = fillFromCards(l, [
      card('a', 'news', { headline: SAMPLE.news[0]?.headline ?? '' }),
      card('b', 'news'),
      card('c', 'news')
    ]);
    expect(used).toEqual(['b']);
    expect(learners.news.slice(0, 3)).toEqual(l.news);
    expect(learners.news).toHaveLength(4);
  });

  it('leaves a long card for a person to shorten, with the slot’s warning', () => {
    const long = 'A very long headline that runs well past the slot limit';
    const { learners } = fillFromCards(blank(), [card('a', 'news', { headline: long })]);
    expect(learners.news[0]?.headline).toBe(long);
    expect(problems(learners).join(' ')).toMatch(/News 1 headline/);
  });
});
