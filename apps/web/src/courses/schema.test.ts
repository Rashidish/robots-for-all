import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bankSchema,
  courseProblems,
  courseSchema,
  moduleBodyProblems,
  moduleSchema,
  passes,
  type CourseModule
} from './schema';

const course = JSON.parse(
  readFileSync('content/courses/crr-foundation/course.json', 'utf8')
) as unknown;

const mod: CourseModule = {
  id: 'ct-unplugged',
  title: 'Computational thinking, unplugged',
  minutes: 90,
  caps: ['C.1'],
  standards: [3],
  outcomes: ['One thing', 'Another thing'],
  checks: [
    { q: 'Question one?', choices: ['a', 'b'], answer: 0 },
    { q: 'Question two?', choices: ['a', 'b', 'c'], answer: 2 }
  ],
  status: 'draft',
  ai_generated: true,
  reviewed_by: null
};

describe('teacher course format (TPD-1)', () => {
  it('the Foundation course and its bank are valid', () => {
    const c = courseSchema.parse(course);
    const bank = bankSchema.parse(
      JSON.parse(readFileSync('content/courses/crr-foundation/questions.json', 'utf8'))
    );
    expect(bank.length).toBeGreaterThanOrEqual(c.final.count);
  });

  it('70% to pass, in whole questions', () => {
    expect(passes(7, 10)).toBe(true);
    expect(passes(6, 10)).toBe(false);
    expect(passes(9, 12)).toBe(true);
    expect(passes(8, 12)).toBe(false);
    expect(passes(11, 15)).toBe(true);
    expect(passes(0, 0)).toBe(false);
  });

  it.each([
    [
      'an answer out of range',
      { ...mod, checks: [{ q: 'Question?', choices: ['a', 'b'], answer: 2 }, mod.checks[1]] }
    ],
    ['one check only', { ...mod, checks: [mod.checks[0]] }],
    ['no standards', { ...mod, standards: [] }],
    ['a bad CAPS code', { ...mod, caps: ['X.1'] }],
    ['published without a reviewer', { ...mod, status: 'published' }]
  ])('a module with %s is refused', (_name, m) => {
    expect(moduleSchema.safeParse(m).success).toBe(false);
  });

  it('a module body has Example, Try together and Your turn, in order', () => {
    expect(moduleBodyProblems('## Example\nx\n## Try together\nx\n## Your turn\nx\n')).toEqual([]);
    expect(moduleBodyProblems('## Example\nx\n## Your turn\nx\n')).toHaveLength(1);
  });

  it('a course names modules that exist, published before it is, and a big enough bank', () => {
    const c = { ...courseSchema.parse(course), final: { count: 5, pass_percent: 70 as const } };
    const modules = new Map([[mod.id, mod]]);
    expect(
      courseProblems({ ...c, modules: ['ct-unplugged'] }, modules, Array(5).fill(mod.checks[0]))
    ).toEqual([]);
    expect(courseProblems({ ...c, modules: ['nope'] }, modules, [])).toEqual([
      'crr-foundation: module "nope" not found in content/courses/modules/',
      'crr-foundation: the final check asks 5 questions but questions.json has 0'
    ]);
    expect(
      courseProblems(
        { ...c, status: 'published', reviewed_by: 'A Person', modules: ['ct-unplugged'] },
        modules,
        Array(5).fill(mod.checks[0])
      )
    ).toEqual(['crr-foundation: module "ct-unplugged" must be published before the course']);
    expect(courseSchema.safeParse({ ...c, modules: ['a', 'a'] }).success).toBe(false);
  });
});
