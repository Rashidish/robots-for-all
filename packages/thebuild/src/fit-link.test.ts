// The fit check's link (docs/specs/the-build.md TB-20, TB-j2): the issue travels in the fragment
// and comes back only as the slots the pages draw.
import { describe, expect, it } from 'vitest';
import { cleanEdition, decodeFitLink, encodeFitLink } from './fit-link';
import { SAMPLE } from './sample';

describe('the fit check link (TB-j2)', () => {
  it('carries every edition and its drops there and back, isiZulu letters included', () => {
    const zu = structuredClone(SAMPLE);
    zu.cover.line = 'Amarobhothi ebusuku ‘ayasiza’';
    zu.drops = ['news4', 'byline'];
    const link = encodeFitLink({
      month: '2027-02',
      number: 3,
      editions: { en: SAMPLE, zu },
      pictures: ['cover', 'story']
    });
    expect(link).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = decodeFitLink(`#${link}`);
    expect(back?.month).toBe('2027-02');
    expect(back?.number).toBe(3);
    expect(back?.pictures).toEqual(['cover', 'story']);
    expect(back?.editions['en']).toEqual(cleanEdition(SAMPLE));
    expect(back?.editions['zu']?.cover.line).toBe('Amarobhothi ebusuku ‘ayasiza’');
    expect(back?.editions['zu']?.drops).toEqual(['news4', 'byline']);
  });

  it('keeps only the slots the pages draw', () => {
    const odd = { ...structuredClone(SAMPLE), extra: '<script>', cover: { line: 7, deck: 'Hi' } };
    const clean = cleanEdition(odd);
    expect(clean && 'extra' in clean).toBe(false);
    expect(clean?.cover).toEqual({ line: '', deck: 'Hi' });
    expect(cleanEdition([])).toBeNull();
    expect(cleanEdition('x')).toBeNull();
  });

  it('refuses a missing or broken link', () => {
    expect(decodeFitLink('')).toBeNull();
    expect(decodeFitLink('#not-a-link')).toBeNull();
    const noMonth = encodeFitLink({
      month: 'soon',
      number: 1,
      editions: { en: SAMPLE },
      pictures: []
    });
    expect(decodeFitLink(noMonth)).toBeNull();
    const badLang = encodeFitLink({
      month: '2027-02',
      number: 1,
      editions: { '../x': SAMPLE },
      pictures: []
    });
    expect(decodeFitLink(badLang)).toBeNull();
  });
});
