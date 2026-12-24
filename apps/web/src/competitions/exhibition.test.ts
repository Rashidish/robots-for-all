import { describe, expect, it } from 'vitest';
import {
  bandForm,
  bandsPayload,
  byBand,
  documentForm,
  documentName,
  documentsPayload,
  documentSummary,
  type EventDocument,
  maxMark,
  mayVoteFor,
  moderationPayload,
  percent,
  rubricTemplate,
  weighted,
  weightPayload,
  peoplesChoice,
  ranked,
  scoreForm,
  scorePayload,
  type Stand
} from './exhibition';

const criteria = [
  { id: 'c1', name: 'The idea', max_points: 10 },
  { id: 'c2', name: 'How well it is built', max_points: 5 }
];
const stand = (over: Partial<Stand>): Stand => ({
  id: 's',
  name: 'Stand',
  place: null,
  about: null,
  team_id: null,
  team: null,
  mark: null,
  judges: null,
  votes: null,
  band: null,
  my_scores: null,
  ...over
});

describe('the exhibition (EV-k3a)', () => {
  it('checks a judge’s scores against each criterion', () => {
    expect(maxMark(criteria)).toBe(15);
    expect(scoreForm(stand({ my_scores: { c1: 8 } }), criteria)).toEqual({ c1: '8', c2: '' });
    expect(scorePayload({ c1: '8', c2: '' }, criteria)).toEqual({ c1: 8 });
    expect(scorePayload({ c1: '8', c2: '6' }, criteria)).toBeNull();
    expect(scorePayload({ c1: '2.5' }, criteria)).toBeNull();
    expect(scorePayload({ c1: '-1' }, criteria)).toBeNull();
    expect(scorePayload({ c1: 8, c2: null }, criteria)).toEqual({ c1: 8 });
  });

  it('ranks stands by mark, sharing places on a tie, and finds the people’s choice', () => {
    const list = [
      stand({ id: 'a', name: 'Arm', mark: 9, judges: 2, votes: 3 }),
      stand({ id: 'b', name: 'Buggy', mark: 11.5, judges: 2, votes: 5 }),
      stand({ id: 'c', name: 'Car', mark: 9, judges: 1, votes: 5 }),
      stand({ id: 'd', name: 'Drone', mark: 0, judges: 0, votes: 0 })
    ];
    expect(ranked(list).map((r) => [r.stand.id, r.place])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2]
    ]);
    expect(peoplesChoice(list).map((s) => s.id)).toEqual(['b', 'c']);
    expect(peoplesChoice([stand({ votes: 0 })])).toEqual([]);
  });

  it('never lets a team vote for its own stand', () => {
    const teamPass = { pass: 'p', label: 'Rhino Rangers', team_id: 't1', stand: null };
    expect(mayVoteFor(teamPass, stand({ team_id: 't1' }))).toBe(false);
    expect(mayVoteFor(teamPass, stand({ team_id: 't2' }))).toBe(true);
    expect(mayVoteFor({ ...teamPass, team_id: null }, stand({ team_id: 't1' }))).toBe(true);
  });
});

describe('medal bands on the exhibition (EV-87)', () => {
  it("starts the form from the defaults, or from the event's bands", () => {
    expect(bandForm([])).toEqual([
      { kind: 'gold', on: true, min: '80' },
      { kind: 'silver', on: true, min: '70' },
      { kind: 'bronze', on: true, min: '60' },
      { kind: 'commended', on: true, min: '50' }
    ]);
    expect(bandForm([{ kind: 'gold', min: 85 }]).map((r) => [r.kind, r.on, r.min])).toEqual([
      ['gold', true, '85'],
      ['silver', false, '70'],
      ['bronze', false, '60'],
      ['commended', false, '50']
    ]);
  });

  it('saves the bands switched on, each lower than the one before', () => {
    const form = bandForm([]);
    expect(bandsPayload(form)).toHaveLength(4);
    expect(bandsPayload(form.map((r) => ({ ...r, on: r.kind === 'gold' })))).toEqual([
      { kind: 'gold', min: 80 }
    ]);
    expect(bandsPayload(form.map((r) => (r.kind === 'silver' ? { ...r, min: '85' } : r)))).toBe(
      null
    );
    expect(bandsPayload(form.map((r) => (r.kind === 'gold' ? { ...r, min: '101' } : r)))).toBe(
      null
    );
    expect(bandsPayload(form.map((r) => ({ ...r, on: false })))).toEqual([]);
  });

  it('groups stands by band, highest first', () => {
    const bands = [
      { kind: 'gold' as const, min: 80 },
      { kind: 'silver' as const, min: 70 },
      { kind: 'bronze' as const, min: 60 }
    ];
    const groups = byBand(
      [
        stand({ id: 'a', name: 'Wind', band: 'silver' }),
        stand({ id: 'b', name: 'Solar', band: 'gold' }),
        stand({ id: 'c', name: 'Arm', band: 'silver' }),
        stand({ id: 'd', name: 'Late', band: null })
      ],
      bands
    );
    expect(groups.map((g) => [g.kind, g.stands.map((s) => s.name)])).toEqual([
      ['gold', ['Solar']],
      ['silver', ['Arm', 'Wind']]
    ]);
  });
});

describe('the project rubric on the exhibition (EV-88)', () => {
  it("names the template's six criteria in the reader's language, weights adding up to 100", () => {
    const c = rubricTemplate((k) => `<${k}>`);
    expect(c).toHaveLength(6);
    expect(c[0]).toEqual({ name: '<comp_rub_c_introduction>', max_points: 10, weight: 10 });
    expect(c.reduce((a, x) => a + x.weight, 0)).toBe(100);
  });

  it('checks weights and moderated marks as the database does', () => {
    expect(weighted([])).toBe(false);
    expect(weighted([{ id: 'a', name: 'A', max_points: 5, weight: 10 }])).toBe(true);
    expect(weighted([{ id: 'a', name: 'A', max_points: 5, weight: null }])).toBe(false);
    expect(weightPayload('')).toBeNull();
    expect(weightPayload('25')).toBe(25);
    expect(weightPayload(0)).toBeUndefined();
    expect(weightPayload('101')).toBeUndefined();
    expect(weightPayload('2.5')).toBeUndefined();
    expect(moderationPayload('64')).toBe(64);
    expect(moderationPayload('64,25')).toBe(64.25);
    expect(moderationPayload('64.255')).toBeNull();
    expect(moderationPayload('101')).toBeNull();
    expect(moderationPayload('')).toBeNull();
    expect(percent(71.25)).toBe('71.3%');
    expect(percent(null)).toBe('');
  });

  it('ranks by the final mark when there is one', () => {
    const r = ranked([
      stand({ id: 'a', name: 'High mark', mark: 18, judges: 2, final: 60 }),
      stand({ id: 'b', name: 'Moderated up', mark: 15, judges: 2, final: 80 })
    ]);
    expect(r.map((x) => [x.stand.name, x.place])).toEqual([
      ['Moderated up', 1],
      ['High mark', 2]
    ]);
  });
});

describe('the document checklist (EV-89)', () => {
  const docs: EventDocument[] = [
    { id: 'd1', kind: 'journal', name: null, where_needed: false },
    { id: 'd2', kind: 'ethics', name: null, where_needed: true },
    { id: 'd3', kind: null, name: 'Logbook photos', where_needed: false }
  ];

  it('starts from the seven listed documents, permission and ethics where needed', () => {
    const form = documentForm([]);
    expect(form).toHaveLength(7);
    expect(form.every((r) => r.on)).toBe(true);
    expect(form.filter((r) => r.where_needed).map((r) => r.kind)).toEqual(['permission', 'ethics']);
    expect(documentsPayload(form)).toHaveLength(7);
  });

  it("keeps the event's choice and its own documents", () => {
    const form = documentForm(docs);
    expect(form.filter((r) => r.on).map((r) => r.kind ?? r.name)).toEqual([
      'journal',
      'ethics',
      'Logbook photos'
    ]);
    expect(documentsPayload(form)).toEqual([
      { kind: 'journal', where_needed: false },
      { kind: 'ethics', where_needed: true },
      { name: 'Logbook photos', where_needed: false }
    ]);
    const twice = [
      ...form,
      { kind: null, name: ' logbook PHOTOS ', on: true, where_needed: false }
    ];
    expect(documentsPayload(twice)).toBeNull();
    expect(documentsPayload([{ kind: null, name: 'x', on: true, where_needed: false }])).toBeNull();
    const many = Array.from({ length: 13 }, (_, i) => ({
      kind: null,
      name: `Doc ${i}`,
      on: true,
      where_needed: false
    }));
    expect(documentsPayload(many)).toBeNull();
  });

  it('names and sums up a project’s documents', () => {
    const t = (k: string) => `[${k}]`;
    expect(documentName(t, docs[0] as EventDocument)).toBe('[comp_doc_k_journal]');
    expect(documentName(t, docs[2] as EventDocument)).toBe('Logbook photos');
    const sum = documentSummary(docs, { d1: 'present', d2: 'not_needed' });
    expect(sum).toMatchObject({ present: 1, needed: 2, unchecked: 1 });
    expect(documentSummary(docs, { d3: 'missing' }).missing.map((d) => d.id)).toEqual(['d3']);
    expect(documentSummary(docs, null).unchecked).toBe(3);
  });
});

describe('documents handed in before the event (EV-SF-c2)', () => {
  it('each kind is handed in its own way, checked as the database checks it', async () => {
    const { documentHandIn, documentHandInProblem, wordCount } = await import('./exhibition');
    expect(
      ['journal', 'abstract', 'plagiarism', 'ethics', null].map((k) =>
        documentHandIn(k as Parameters<typeof documentHandIn>[0])
      )
    ).toEqual(['pages', 'text', 'declaration', 'on_the_day', 'pages']);
    expect(wordCount('  We built  a car. ')).toBe(4);
    expect(wordCount('   ')).toBe(0);
    const none = { pages: 0, abstract: '', declared: false };
    expect(documentHandInProblem('pages', none)).toBe('pages');
    expect(documentHandInProblem('pages', { ...none, pages: 12 })).toBeNull();
    expect(documentHandInProblem('pages', { ...none, pages: 13 })).toBe('pages');
    expect(documentHandInProblem('text', { ...none, abstract: 'word '.repeat(250) })).toBeNull();
    expect(documentHandInProblem('text', { ...none, abstract: 'word '.repeat(251) })).toBe('words');
    expect(documentHandInProblem('declaration', none)).toBe('declare');
    expect(documentHandInProblem('declaration', { ...none, declared: true })).toBeNull();
    expect(documentHandInProblem('on_the_day', none)).toBe('on_the_day');
  });
});

describe('levels that feed the next one (EV-SF-d1)', () => {
  it('the round form gives the rule the database takes, or nothing when wrong', async () => {
    const { roundForm, roundPayload } = await import('./exhibition');
    const f = roundForm('school', { by: 'band', bands: ['gold'] });
    expect(f).toMatchObject({ level: 'school', by: 'band', top: '' });
    expect(f.bands.gold).toBe(true);
    f.bands.silver = true;
    expect(roundPayload(f)).toEqual({
      level: 'school',
      rule: { by: 'band', bands: ['gold', 'silver'] }
    });
    expect(
      roundPayload({ ...f, bands: { ...f.bands, gold: false, silver: false } })
    ).toBeUndefined();
    expect(roundPayload({ ...f, by: 'top', top: '5' })).toEqual({
      level: 'school',
      rule: { by: 'top', n: 5 }
    });
    expect(roundPayload({ ...f, by: 'top', top: '0' })).toBeUndefined();
    expect(roundPayload({ ...f, by: 'top', top: '2.5' })).toBeUndefined();
    expect(roundPayload({ ...roundForm(null, null) })).toEqual({ level: null, rule: null });
  });
});
