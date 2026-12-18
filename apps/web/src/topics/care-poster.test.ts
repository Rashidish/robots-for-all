import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { careRules } from './care-poster';

describe('Board care poster rules (BC-4)', () => {
  it('takes each numbered rule bold name from How it works', () => {
    const body = `## How it works\n\n1. **Static.** Touch metal.\n2. **Hold it by the edges.** Not the pins.\n\n**Red flags:** heat.\n\n## Try it\n\n1. **Not a rule.** Here.`;
    expect(careRules(body)).toEqual(['Static', 'Hold it by the edges']);
    expect(careRules('## Try it\n\nNo numbered rules here.')).toEqual([]);
  });

  it('finds the seven rules in the topic', () => {
    const md = readFileSync(
      new URL('../../../../content/electronics/look-after-your-board/index.md', import.meta.url),
      'utf8'
    );
    expect(careRules(md)).toHaveLength(7);
  });
});
