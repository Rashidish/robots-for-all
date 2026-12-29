import { describe, expect, it } from 'vitest';
import { LINE_ART_NAMES } from '../line-art-names';
import { ELECTRONICS_FAMILIES } from '../electronics/schema';
import { MACHINE_FAMILIES } from '../machines/schema';
import { isRevampKind, topicArt } from './tile-art';

describe('topic tile art (APR-15)', () => {
  it('uses only the kit drawings: gears for every mechanism', () => {
    for (const f of MACHINE_FAMILIES) expect(topicArt('machines', f)).toBe('gears');
  });

  it('gives every electronics family a kit drawing', () => {
    for (const f of ELECTRONICS_FAMILIES) {
      const art = topicArt('electronics', f);
      expect(art && LINE_ART_NAMES.includes(art)).toBe(true);
    }
    expect(topicArt('electronics', 'senses')).toBe('follower');
  });

  it('leaves Cyber and AI topics as they are', () => {
    expect(topicArt('cyber', 'scams')).toBeUndefined();
    expect(isRevampKind('cyber')).toBe(false);
    expect(isRevampKind('ai')).toBe(false);
    expect(isRevampKind('machines')).toBe(true);
    expect(isRevampKind('electronics')).toBe(true);
  });
});
