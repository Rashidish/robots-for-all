import { describe, expect, it } from 'vitest';
import {
  isDraftKind,
  kindsFor,
  parseSources,
  parseUses,
  quoteBlock,
  sourcesText,
  switchFor
} from './growth';

describe('growth engine drafts (GE-a1)', () => {
  it('reads sources one per line, fact | source, and lists the lines it could not read', () => {
    const { sources, bad } = parseSources(
      '4,500 learners | Impact report, Nov 2026\n\n  no source here\nKit cost R15 | Parts catalogue'
    );
    expect(sources).toEqual([
      { fact: '4,500 learners', source: 'Impact report, Nov 2026' },
      { fact: 'Kit cost R15', source: 'Parts catalogue' }
    ]);
    expect(bad).toEqual(['no source here']);
    expect(parseSources(sourcesText(sources)).sources).toEqual(sources);
  });

  it('gives fundraising proposals and letters, communications the rest, the owner all', () => {
    expect(kindsFor(['fundraising'])).toEqual(['proposal', 'letter']);
    expect(kindsFor(['communications'])).toEqual(['newsletter', 'social', 'event_followup']);
    expect(kindsFor(['owner'])).toHaveLength(5);
    expect(kindsFor(['reviewer'])).toEqual([]);
    expect(isDraftKind('social')).toBe(true);
    expect(isDraftKind('toString')).toBe(false);
    expect(switchFor('letter')).toBe('funders_ai');
    expect(switchFor('event_followup')).toBe('newsletter_ai');
    expect(switchFor('social')).toBe('social_ai');
  });
});

describe('testimonials (GE-e)', () => {
  it('keeps only the known uses, each once', () => {
    expect(parseUses(['social', 'billboards', 'social', 'proposals', 3])).toEqual([
      'social',
      'proposals'
    ]);
    expect(parseUses([])).toEqual([]);
  });

  it('puts the quote in marks with the attribution the person chose', () => {
    expect(quoteBlock('It works.', 'Thandi M., teacher')).toBe('“It works.”\n— Thandi M., teacher');
    expect(quoteBlock('It works.', '')).toBe('“It works.”');
  });
});
