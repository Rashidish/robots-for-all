import { describe, expect, it } from 'vitest';
import { clock, draftMonth, editorPages, readForm } from './form';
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
