import { describe, expect, it } from 'vitest';
import type { GitHub } from './github';
import {
  lessonSource,
  mondayOf,
  nuggetSource,
  outcomesOf,
  parseHashtags,
  parseList,
  parseTimes,
  slotLabel
} from './social';

const repo = (files: Record<string, string>) =>
  ({
    readFile: async (path: string) => {
      const text = files[path];
      if (text === undefined) throw new Error('not found');
      return { text, sha: 'x' };
    }
  }) as unknown as GitHub;

const LESSON = (status: string) => `---
id: p1-crank-01
title: Crank-powered waving rhino
phase: 1
grades: [3, 4]
outcomes:
  - "Explain how a crank turns a wheel"
  - Build a waving rhino
status: ${status}
---
## Predict
`;

describe('social settings forms', () => {
  it('reads lists, hashtags and times', () => {
    expect(parseList('banking\n\n  bank \nbanking')).toEqual(['banking', 'bank']);
    expect(parseHashtags('#STEM cardboard, ##robots #')).toEqual(['STEM', 'cardboard', 'robots']);
    expect(parseTimes('17:00, 08:00, 25:00, 7:5')).toEqual(['08:00', '17:00']);
  });

  it('finds the Monday of a week and labels a slot in South African time', () => {
    expect(mondayOf('2027-01-07')).toBe('2027-01-04');
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(mondayOf('nope')).toBeNull();
    expect(slotLabel('2027-01-05T06:00:00+00:00')).toBe('Tue 2027-01-05 08:00');
    expect(slotLabel(null)).toMatch(/rhythm is full/);
  });
});

describe('lesson and Nugget sources (SOC-1)', () => {
  it('takes a published lesson only, with its title, grades and outcomes', async () => {
    expect(outcomesOf(LESSON('published'))).toEqual([
      'Explain how a crank turns a wheel',
      'Build a waving rhino'
    ]);
    const text = await lessonSource(
      repo({ 'content/lessons/p1-crank-01/index.md': LESSON('published') }),
      'p1-crank-01'
    );
    expect(text).toContain('Lesson: Crank-powered waving rhino');
    expect(text).toContain('Grades: 3, 4');
    expect(text).toContain('Learners will: Build a waving rhino');
    expect(
      await lessonSource(
        repo({ 'content/lessons/p1-crank-01/index.md': LESSON('in_review') }),
        'p1-crank-01'
      )
    ).toBeNull();
    expect(await lessonSource(repo({}), 'p1-crank-01')).toBeNull();
    expect(await lessonSource(repo({}), '../secrets')).toBeNull();
  });

  it('takes a published Nugget only, with its English title and goal', async () => {
    const files = {
      'content/nuggets/big-square/nugget.json': JSON.stringify({
        status: 'published',
        tool: 'code',
        band: '3-4'
      }),
      'content/i18n/en.json': JSON.stringify({
        nugget_big_square_title: 'Big square',
        nugget_big_square_goal: 'Drive the robot round a big square.'
      })
    };
    const text = await nuggetSource(repo(files), 'big-square');
    expect(text).toContain('Nugget: Big square');
    expect(text).toContain('Goal: Drive the robot round a big square.');
    files['content/nuggets/big-square/nugget.json'] = JSON.stringify({ status: 'in_review' });
    expect(await nuggetSource(repo(files), 'big-square')).toBeNull();
  });
});
