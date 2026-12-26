import { describe, expect, it } from 'vitest';
import {
  isDraftKind,
  kindsFor,
  parseSources,
  readTestimonial,
  sourcesText,
  switchFor,
  testimonialSourceLine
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

describe('testimonials (GE-13)', () => {
  const form = (entries: [string, string][]) => {
    const f = new FormData();
    for (const [k, v] of entries) f.append(k, v);
    return f;
  };
  const good: [string, string][] = [
    ['name', 'Nomsa'],
    ['role', 'teacher'],
    ['quote', 'Our learners loved the crank robot.'],
    ['show_role', 'on'],
    ['uses', 'proposals'],
    ['uses', 'billboards'],
    ['consent_on', '2026-12-20'],
    ['consent_how', 'email'],
    ['no_child', 'on']
  ];

  it('reads the form, keeping only the uses we offer, and needs the no-child tick', () => {
    const read = readTestimonial(form(good));
    expect('args' in read && read.args).toMatchObject({
      p_role: 'teacher',
      p_uses: ['proposals'],
      p_show_name: false,
      p_show_role: true,
      p_no_child: true
    });
    expect(readTestimonial(form(good.filter(([k]) => k !== 'no_child')))).toEqual({
      error: expect.stringMatching(/child/)
    });
    expect(
      readTestimonial(form([...good.filter(([k]) => k !== 'role'), ['role', 'learner']]))
    ).toEqual({ error: 'Choose their role.' });
  });

  it('gives a draft one source line that the sources box reads back', () => {
    const line = testimonialSourceLine('A | B\nC', 'Teacher', 'testimonial:abc');
    expect(parseSources(line).sources).toEqual([
      { fact: 'A B C — Teacher', source: 'testimonial:abc' }
    ]);
  });
});
