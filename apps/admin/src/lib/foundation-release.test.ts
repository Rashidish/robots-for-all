import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { lessonFromFoundation, releaseBody, releaseBranch } from './foundation-release';
import { lessonSchema } from '../../../web/src/lessons/schema';

const FRONT = {
  title: 'Bottle-top wheels: a "fast" cart',
  phase: 1,
  grades: [4, 5],
  mechanism: 'wheel',
  history: 'Wheels were first used for pottery.',
  duration_minutes: 45,
  cost_estimate_zar: 5,
  parts: [{ item: 'bottle tops', qty: 4, substitute: 'card circles' }],
  outcomes: ['Explain what an axle does', 'Build a cart that rolls'],
  concepts: ['axle'],
  safety: { adult_help: true, notes: ['An adult makes the holes with a skewer.'] },
  assessment: ['I can build a cart', 'I can explain an axle', 'I can test my cart']
};
const BODY = [
  '## Predict',
  'What will roll?',
  '![Four bottle tops on two skewers](picture:tops.webp)',
  '## Run',
  'Build it.',
  '## Investigate',
  'Look.',
  '## Modify',
  'Change.',
  '## Make',
  'Make.'
].join('\n');

describe('releasing a foundation lesson (FO-23)', () => {
  it('writes a lesson file our checks accept, in review and credited', () => {
    const text = lessonFromFoundation(FRONT, BODY, 'p1-wheel-04', 'Ubuntu Robotics Trust');
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
    const front = parse(m?.[1] ?? '') as Record<string, unknown>;
    expect(front).toMatchObject({ id: 'p1-wheel-04', status: 'in_review', title: FRONT.title });
    expect(lessonSchema.safeParse(front).success).toBe(true);
    expect(m?.[2]).toContain('## Teacher notes');
    expect(m?.[2]).toContain('written by Ubuntu Robotics Trust');
    expect(m?.[2]).toContain('To add: a picture without words showing Four bottle tops');
    expect(m?.[2]).not.toContain('picture:');
  });

  it('puts the credit in existing Teacher notes, before Try at home otherwise', () => {
    expect(releaseBody('## Make\nx\n## Teacher notes\nOld note.', 'Credit.')).toBe(
      '## Make\nx\n## Teacher notes\n\nCredit.\nOld note.'
    );
    expect(releaseBody('## Make\nx\n## Try at home\nTry.', 'Credit.')).toBe(
      '## Make\nx\n## Teacher notes\n\nCredit.\n\n## Try at home\nTry.'
    );
  });

  it('names a back-office branch', () => {
    expect(releaseBranch('p1-wheel-04', new Date('2026-12-11T10:20:30Z'))).toBe(
      'admin/foundation-lesson-p1-wheel-04-20261211-102030'
    );
  });
});
