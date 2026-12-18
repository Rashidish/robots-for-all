import { describe, expect, it } from 'vitest';
import {
  capsBranch,
  capsOf,
  capsPreviewLessons,
  choicesFor,
  fromAi,
  lessonWords,
  notOffered,
  withCaps,
  WORDS_MAX,
  type Suggestion
} from './caps';
import { summarise } from './lessons';

const lesson = `---
id: p1-crank-01
title: Crank-powered waving rhino
phase: 1
grades: [3, 4]
caps: [R.5]
status: draft
---

## Predict
`;

describe('the CAPS code picker (caps-reference CR-5)', () => {
  it('offers only codes that fit the grades, per phase', () => {
    const r = choicesFor([0]).map((c) => c.code);
    expect(r).toContain('C.1');
    expect(r).not.toContain('R.3'); // N/A in Grade R
    expect(r).not.toContain('D.10');
    const mixed = choicesFor([3, 4]);
    expect(mixed.find((c) => c.code === 'R.5')?.phase).toBe('foundation');
    expect(mixed.find((c) => c.code === 'RS.4.3')?.phase).toBe('intermediate');
    expect(mixed.some((c) => c.code === 'RS.5.3')).toBe(false);
    // Senior codes carry what they cover in the lesson's first grade.
    expect(choicesFor([9]).find((c) => c.code === 'R.2')?.summary).toContain('exoskeletons');
    expect(choicesFor([1, 2]).find((c) => c.code === 'C.7')?.grades).toBe('1, 2');
  });

  it('reads and writes only the caps line', () => {
    expect(capsOf(lesson)).toEqual(['R.5']);
    const order = choicesFor([3, 4]).map((c) => c.code);
    const next = withCaps(lesson, ['RS.4.3', 'C.1', 'R.5', 'C.1'], order);
    expect(capsOf(next)).toEqual(['C.1', 'R.5', 'RS.4.3']);
    expect(next.replace(/^caps:.*$/m, 'caps: [R.5]')).toBe(lesson);
    const none = lesson.replace('caps: [R.5]\n', '');
    expect(withCaps(none, ['C.1'], order)).toContain('caps: [C.1]\nstatus: draft');
    expect(withCaps(lesson, [], order)).toContain('caps: []\n');
    expect(() => withCaps(lesson.replace('caps: [R.5]', 'caps:\n  - R.5'), [], order)).toThrow(
      'list like'
    );
  });

  it('refuses codes that are not offered, and names the branch', () => {
    expect(notOffered(['C.1', 'R.3', 'X.1'], choicesFor([0]))).toEqual(['R.3', 'X.1']);
    expect(capsBranch('p1-crank-01', new Date('2026-12-10T08:09:10Z'))).toBe(
      'admin/caps-p1-crank-01-20261210-080910'
    );
  });

  it('marks codes that came from the AI, and reads the lesson words', () => {
    const order = choicesFor([3, 4]).map((c) => c.code);
    const ai = withCaps(lesson, ['C.1'], order, true);
    expect(ai).toContain('caps: [C.1]\ncaps_suggested_by: ai\n');
    // Saving again by hand drops the mark; no codes never carry it.
    expect(withCaps(ai, ['C.1'], order)).not.toContain('caps_suggested_by');
    expect(withCaps(lesson, [], order, true)).not.toContain('caps_suggested_by');
    const done: Suggestion = {
      id: 'x',
      lesson_id: 'p1-crank-01',
      status: 'done',
      codes: [{ code: 'C.1', reason: 'r' }],
      created_at: '',
      batch: null
    };
    expect(fromAi(['R.5', 'C.1'], done)).toBe(true);
    expect(fromAi(['R.5'], done)).toBe(false);
    expect(fromAi(['C.1'], { ...done, status: 'failed' })).toBe(false);
    expect(fromAi(['C.1'], null)).toBe(false);
    const words = lessonWords(lesson);
    expect(words.length).toBeLessThanOrEqual(WORDS_MAX);
    expect(words).not.toContain('caps:');
  });
});

describe('capsPreviewLessons (Lessons → CAPS page preview)', () => {
  const lesson = (id: string, caps: string, status: string) => {
    const text = `---\nid: ${id}\ntitle: Lesson ${id}\nphase: 2\ngrades: [4]\nstatus: ${status}\ncaps: ${caps}\n---\nBody\n`;
    return { summary: summarise(id, text), text };
  };

  it('lists every lesson whatever its status, with its codes, in id order', () => {
    const out = capsPreviewLessons([
      lesson('p2-b-01', '[]', 'published'),
      lesson('p2-a-01', '[A1, B2]', 'in_review')
    ]);
    expect(out.map((l) => [l.id, l.caps, l.status])).toEqual([
      ['p2-a-01', ['A1', 'B2'], 'in_review'],
      ['p2-b-01', [], 'published']
    ]);
    expect(out[0]?.grades).toEqual([4]);
  });
});
