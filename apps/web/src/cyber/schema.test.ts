import { describe, expect, it } from 'vitest';
import { checkSections, gradeRange } from '../topics/schema';
import { CYBER_SECTIONS, cyberSchema, cyberTranslationSchema } from './schema';

const topic = {
  id: 'one-time-codes',
  title: 'One-time codes',
  family: 'accounts',
  grades: [0, 1, 2],
  card: 'A one-time code is a short number that proves it is really you.',
  picture_alt: 'A phone showing a code (1).',
  history: 'Frank Miller described a one-time pad in 1882.',
  safety: { adult_help: false, notes: ['Use made-up codes only.'] },
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

describe('Cyber topics (cyber spec CY-1)', () => {
  it('start at Grade R and have no stand-ins or real part', () => {
    const parsed = cyberSchema.parse(topic);
    expect(parsed.grades).toEqual([0, 1, 2]);
    expect('stand_ins' in parsed).toBe(false);
    expect(cyberSchema.safeParse({ ...topic, family: 'gears' }).success).toBe(false);
  });

  it('need a reviewer to publish', () => {
    expect(cyberSchema.safeParse({ ...topic, status: 'published' }).success).toBe(false);
    expect(
      cyberSchema.safeParse({ ...topic, status: 'published', reviewed_by: 'A Reviewer' }).success
    ).toBe(true);
  });

  it('have the Lookout Check sections, in order', () => {
    const body = CYBER_SECTIONS.map((s) => `## ${s}\n\ntext\n`).join('\n');
    expect(checkSections(body, CYBER_SECTIONS)).toEqual([]);
    expect(checkSections('## How it works\nx\n## Try it\ny\n', CYBER_SECTIONS)).toHaveLength(1);
  });

  it('translations hold the words without stand-ins', () => {
    const t = cyberTranslationSchema.parse({
      title: 'Amakhodi',
      card: 'Ikhodi yesikhashana iyinombolo emfushane eqinisekisa ukuthi nguwe.',
      picture_alt: 'Ifoni ekhombisa ikhodi (1).',
      history: 'UFrank Miller wachaza i-one-time pad ngo-1882.',
      safety_notes: ['Sebenzisa amakhodi okwenziwa kuphela.'],
      translated_from: '0123456789abcdef',
      status: 'draft',
      ai_generated: true,
      reviewed_by: null
    });
    expect('stand_ins' in t).toBe(false);
  });

  it('show Grade R as R', () => {
    expect(gradeRange([0, 1, 2, 3])).toBe('R–3');
    expect(gradeRange([0])).toBe('R');
    expect(gradeRange([4, 6])).toBe('4, 6');
  });
});
