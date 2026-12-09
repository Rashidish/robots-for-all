import { describe, expect, it } from 'vitest';
import { parseEdition } from './newsletter';
import {
  aiFacts,
  draftFromFacts,
  type Facts,
  placeName,
  withOpenings,
  wordingHash
} from './newsletter-draft';

const facts: Facts = {
  month: '2026-12',
  lessons: ['p1-crank-01', 'gone-lesson'],
  competitions: [
    {
      name: 'Rhino Run | Cup',
      opens_at: '2026-12-01T08:00:00Z',
      closes_at: '2026-12-15T20:00:00Z',
      official: true
    }
  ],
  results: [
    {
      competition: 'Maze Cup',
      places: [
        { bracket: '4-6', place: 1, kind: 'team', name: 'Rhinos', organisation: 'Sunrise Primary' },
        { bracket: '4-6', place: 2, kind: 'learner', name: null, organisation: 'Ocean View' }
      ]
    }
  ]
};
const lessons = [{ id: 'p1-crank-01', title: 'Crank rhino', phase: 1, grades: [3, 4] }];

describe('Draft from this month (NL-c1)', () => {
  it('writes both editions from the facts, in lines the editor accepts', () => {
    const d = draftFromFacts(facts, lessons, true);
    expect(d.adultTitle).toBe('Robots For All news: December 2026');
    expect(d.adultBody).toContain('- Crank rhino | Grades 3–4 | /lessons/p1-crank-01/');
    expect(d.adultBody).not.toContain('gone-lesson');
    expect(d.adultBody).toContain('- Rhino Run Cup | Official, 1 Dec to 15 Dec | /competitions/');
    expect(d.adultBody).toContain('- 2nd | Learner from Ocean View');
    expect(d.adultBody).toContain('[See what we did together](/impact/)');
    expect(d.childBody).not.toContain('/impact/');
    expect(parseEdition(d.adultTitle, d.adultBody, false).problems).toEqual([]);
    expect(parseEdition(d.childTitle, d.childBody, true).problems).toEqual([]);
  });

  it('names places as the leaderboard does', () => {
    expect(
      placeName({ bracket: '7-9', place: 3, kind: 'adult', name: null, organisation: null })
    ).toBe('An adult');
    expect(
      placeName({ bracket: '7-9', place: 1, kind: 'team', name: 'Bees', organisation: 'Club' })
    ).toBe('Bees, Club');
  });

  it('leaves a note to write when there is nothing new', () => {
    const d = draftFromFacts(
      { month: '2026-11', lessons: [], competitions: [], results: [] },
      [],
      false
    );
    expect(parseEdition(d.adultTitle, d.adultBody, false).problems).toEqual([]);
    expect(parseEdition(d.childTitle, d.childBody, true).problems).toEqual([]);
  });
});

describe('AI wording (NL-c2)', () => {
  it('sends titles and names of competitions, never who placed', () => {
    const f = aiFacts(facts, lessons);
    expect(f).toEqual({
      month: 'December 2026',
      lessons: ['Crank rhino'],
      competitions: ['Rhino Run Cup'],
      results: 1
    });
    expect(JSON.stringify(f)).not.toMatch(/Rhinos|Ocean View|Sunrise/);
  });

  it('puts the openings first, still lines the editor accepts', () => {
    const d = withOpenings(draftFromFacts(facts, lessons, false), {
      adult: 'A busy month.\nNew lessons and a cup.',
      child: 'Build a rhino!'
    });
    expect(d.adultBody.split('\n')[0]).toBe('A busy month. New lessons and a cup.');
    expect(d.childBody.split('\n')[0]).toBe('Build a rhino!');
    expect(parseEdition(d.childTitle, d.childBody, true).problems).toEqual([]);
  });

  it('tells edited wording from the AI draft', async () => {
    const a = await wordingHash('Hi\r\nthere', 'Kids');
    expect(await wordingHash('Hi\nthere\n', 'Kids')).toBe(a);
    expect(await wordingHash('Hi there', 'Kids')).not.toBe(a);
  });
});
