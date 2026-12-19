import { describe, expect, it } from 'vitest';
import { pathKey, pathProblems, type PathKnown } from './schema';

const known = (over: Partial<PathKnown> = {}): PathKnown => ({
  folder: 'robot-pet',
  lessons: new Map([
    ['p1-crank-01', { status: 'published', kit: 'cardboard' }],
    ['p1-cam-01', { status: 'in_review', kit: 'cardboard' }],
    ['p2-motor-01', { status: 'published', kit: 'motor' }]
  ]),
  words: new Set([pathKey('robot-pet', 'name'), pathKey('robot-pet', 'about')]),
  ...over
});
const path = (over: Record<string, unknown> = {}) => ({
  id: 'robot-pet',
  level: 'builder',
  interests: ['animals'],
  kit: 'cardboard',
  lessons: ['p1-crank-01', 'p1-cam-01'],
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null,
  ...over
});

describe('learning paths (LW-14)', () => {
  it('accepts a good path', () => {
    expect(pathProblems(path(), known())).toEqual([]);
  });

  it('fails a path naming a lesson that does not exist (acceptance 7)', () => {
    expect(pathProblems(path({ lessons: ['p1-crank-01', 'p1-nope-01'] }), known())).toEqual([
      'path "robot-pet": lesson "p1-nope-01" not found'
    ]);
  });

  it('keeps published paths to published, reviewed lessons and the kit it names', () => {
    const problems = pathProblems(
      path({ status: 'published', lessons: ['p1-cam-01', 'p2-motor-01', 'p2-motor-01'] }),
      known()
    );
    expect(problems).toEqual([
      'path "robot-pet": a published path needs reviewed_by (a person must review it first)',
      'path "robot-pet": a published path can only list published lessons ("p1-cam-01" is not)',
      'path "robot-pet": lesson "p2-motor-01" needs motor, more than the path\'s kit (cardboard)',
      'path "robot-pet": lesson "p2-motor-01" listed twice',
      'path "robot-pet": lesson "p2-motor-01" needs motor, more than the path\'s kit (cardboard)'
    ]);
  });

  it('needs its words and a folder that matches', () => {
    expect(pathProblems(path(), known({ folder: 'pet', words: new Set() }))).toEqual([
      'path "pet": id "robot-pet" must match the folder name',
      'path "pet": add "path_robot_pet_name" to content/i18n/en.json',
      'path "pet": add "path_robot_pet_about" to content/i18n/en.json'
    ]);
    expect(pathProblems({ ...path(), id: 'pet-2' }, known())[0]).toMatch(/lower-case words/);
  });
});
