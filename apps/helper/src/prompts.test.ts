import { describe, expect, it } from 'vitest';
import { PROMPTS, promptFor } from './prompts.ts';

describe('the helper prompts', () => {
  it('keeps version 1 as it was, without online safety', () => {
    for (const v of ['adult-v1', 'child-v1', 'faq-v1']) {
      expect(PROMPTS[v]).toContain('Safety comes first, always');
      expect(PROMPTS[v]).not.toContain('Online safety');
    }
  });

  it('version 2 adds online safety for adults and children (cyber CY-12)', () => {
    for (const v of ['adult-v2', 'child-v2']) {
      const p = PROMPTS[v] ?? '';
      expect(p).toContain('staying safe online');
      expect(p).toContain('Online safety:');
      expect(p).toMatch(/number on the card or in the banking app/);
      expect(p).toContain('SAFPS');
      expect(p).toMatch(/Never write messages, calls or pages that pretend/);
      // Everything from version 1 is still there.
      expect(p).toContain('Never suggest coin or button cells.');
    }
    expect(PROMPTS['adult-v2']).toContain('experienced colleague');
    expect(PROMPTS['child-v2']).toContain('Childline on 116');
    expect(PROMPTS['child-v2']).toMatch(/never share a code, password or picture/);
  });

  it('picks a version only for its own audience', () => {
    expect(promptFor('adult-v2', 'adult')).toBe(PROMPTS['adult-v2']);
    expect(promptFor('child-v2', 'child')).toBe(PROMPTS['child-v2']);
    expect(promptFor('adult-v2', 'child')).toBe(PROMPTS['child-v1']);
    expect(promptFor('adult-v9', 'adult')).toBe(PROMPTS['adult-v1']);
  });
});
