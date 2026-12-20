// Longer languages (docs/specs/the-build.md TB-20): guide limits + 30%, the drop order proposed
// and confirmed, and words wider than their column.
import { describe, expect, it } from 'vitest';
import { fitProblems, longWords, pageFits } from './fit';
import { editorPages, readForm } from './form';
import { layout, problems, type Learners } from './issue';
import { SAMPLE } from './sample';

/** An issue with every slot full: its English limit times `by` (1.2 is 20% longer), short words. */
function full(by: number): Learners {
  const values = new Map<string, string>();
  for (const page of editorPages(SAMPLE))
    for (const f of page.fields)
      values.set(
        f.name,
        ['text', 'area'].includes(f.kind)
          ? 'ab '
              .repeat(f.max)
              .slice(0, Math.floor(f.max * by))
              .trim()
          : f.value
      );
  return readForm((n) => values.get(n) ?? null);
}

describe('longer languages (TB-20)', () => {
  it('English needs no drops and has no fit problems', () => {
    expect(fitProblems(SAMPLE, 'en')).toEqual([]);
    expect(fitProblems(SAMPLE, 'zu')).toEqual([]);
    for (const f of pageFits(full(1))) expect(f.proposed).toEqual([]);
    for (const f of pageFits(full(1.15))) expect(f.proposed).toEqual([]);
  });

  it('gives another language its guide limits: the English ones + 30%', () => {
    const l = structuredClone(SAMPLE);
    l.cover.line = 'a'.repeat(36); // English 28, isiZulu 36
    expect(problems(l, { lang: 'zu' })).toEqual([]);
    expect(problems(l)).toContain('Cover line: 36 characters, at most 28');
    l.cover.line = 'a'.repeat(37);
    expect(problems(l, { lang: 'zu' })).toContain('Cover line: 37 characters, at most 36');
  });

  it('proposes the drops in order once a page runs more than 15% over, and a person confirms them', () => {
    const l = full(1.29);
    const fits = pageFits(l);
    const page = (n: number) => fits.find((f) => f.page === n);
    expect(page(2)?.proposed).toEqual(['news4']);
    expect(page(3)?.proposed[0]).toBe('did3');
    const blocked = fitProblems(l, 'zu');
    expect(blocked.some((p) => p.startsWith('Page 2:') && p.includes('the 4th news item'))).toBe(
      true
    );
    // A person ticks every proposal.
    l.drops = fits.flatMap((f) => f.proposed);
    expect(fitProblems(l, 'zu').filter((p) => p.startsWith('Page'))).toEqual([]);
    for (const f of pageFits(l)) expect(f.proposed).toEqual([]);
  });

  it('asks for shorter words when even the drops leave a page more than 30% over', () => {
    const l = full(1.6);
    l.drops = ['news4', 'did3', 'names', 'byline', 'robotStandfirst', 'recordJoin', 'coming3'];
    expect(fitProblems(l, 'zu').some((p) => p.endsWith('shorten them'))).toBe(true);
  });

  it('flags a word wider than its column; a soft hyphen splits it', () => {
    const l = structuredClone(SAMPLE);
    const first = l.news[0];
    if (!first) throw new Error('the sample has news');
    first.body = 'Abafundi bakhe irobhothiyokuhambahambayamakhadibhodi.';
    expect(longWords(l)).toEqual([
      { slot: 'news.0.body', word: 'irobhothiyokuhambahambayamakhadibhodi.' }
    ]);
    expect(fitProblems(l, 'zu')).toContain(
      'A word wider than its column (news.0.body): "irobhothiyokuhambahambayamakhadibhodi."; add a soft hyphen or reword'
    );
    first.body = 'Abafundi bakhe irobhothi\u00adyokuhambahamba\u00adyamakhadibhodi.';
    expect(longWords(l)).toEqual([]);
  });

  it('closes the pages up around the confirmed drops', () => {
    const l = structuredClone(SAMPLE);
    const before = layout(l);
    l.drops = ['news4', 'did3', 'names', 'byline', 'robotStandfirst', 'recordJoin', 'coming3'];
    const after = layout(l);
    expect(after.newsColumns.flat()).toHaveLength(before.newsColumns.flat().length - 1);
    expect(after.did).toHaveLength(2);
    expect(after.makerGrows).toBe(true);
    expect(after.coming).toHaveLength(Math.min(before.coming.length, 3));
    expect([after.namesShort, after.byline, after.robotStandfirst, after.recordJoin]).toEqual([
      true,
      false,
      false,
      true
    ]);
  });

  it('reads the ticked drops from the editor form', () => {
    const form: Record<string, string> = { 'drop.news4': 'yes', 'drop.byline': 'yes' };
    expect(readForm((n) => form[n]).drops).toEqual(['news4', 'byline']);
    expect(readForm(() => null).drops).toBeUndefined();
  });
});
