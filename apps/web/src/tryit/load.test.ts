import { describe, expect, it } from 'vitest';
import { duplicateChallenges, tryItsProblems } from './load';

describe('Try it challenge ids', () => {
  it('are unique across topics in the content', () => {
    expect(tryItsProblems().filter((p) => p.includes('must be unique'))).toEqual([]);
  });

  it('a challenge id used by two topics is a problem', () => {
    const files = {
      'content/machines/cam/try-it.json': { challenges: [{ id: 'gentle_lift' }] },
      'content/machines/crank/try-it.json': { challenges: [{ id: 'gentle_lift' }, { id: 'fast' }] }
    };
    expect(duplicateChallenges(files)).toEqual([
      'content/machines/crank/try-it.json: challenge "gentle_lift" is also in cam; challenge ids must be unique'
    ]);
  });
});
