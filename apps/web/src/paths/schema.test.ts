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
  badges: new Map([
    [
      'path-robot-pet',
      { status: 'in_review', rule: { kind: 'lessons_all', lessons: ['p1-cam-01', 'p1-crank-01'] } }
    ]
  ]),
  ...over
});
const path = (over: Record<string, unknown> = {}) => ({
  id: 'robot-pet',
  level: 'builder',
  interests: ['animals'],
  kit: 'cardboard',
  lessons: ['p1-crank-01', 'p1-cam-01'],
  badge: 'path-robot-pet',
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
      'path "robot-pet": lesson "p1-nope-01" not found',
      'path "robot-pet": badge "path-robot-pet" must have the rule lessons_all with exactly the path\'s lessons'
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
      'path "robot-pet": lesson "p2-motor-01" needs motor, more than the path\'s kit (cardboard)',
      'path "robot-pet": badge "path-robot-pet" must have the rule lessons_all with exactly the path\'s lessons',
      'path "robot-pet": a published path needs a published badge ("path-robot-pet" is not)'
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

  it('needs its own badge with exactly its lessons (LW-15)', () => {
    expect(pathProblems(path({ badge: 'nope' }), known())).toEqual([
      'path "robot-pet": badge "nope" not found in content/badges'
    ]);
    const other = known({
      badges: new Map([
        ['path-robot-pet', { status: 'draft', rule: { kind: 'lessons_done', lessons: [] } }]
      ])
    });
    expect(pathProblems(path(), other)).toEqual([
      'path "robot-pet": badge "path-robot-pet" must have the rule lessons_all with exactly the path\'s lessons'
    ]);
  });

  it('a family path needs family roles on every lesson (LW-18)', () => {
    expect(pathProblems(path({ family: true }), known())).toEqual([
      'path "robot-pet": a family path\'s lessons all need family roles ("p1-crank-01" has none)',
      'path "robot-pet": a family path\'s lessons all need family roles ("p1-cam-01" has none)'
    ]);
    const families = known({
      lessons: new Map([
        ['p1-crank-01', { status: 'published', kit: 'cardboard', family: true }],
        ['p1-cam-01', { status: 'in_review', kit: 'cardboard', family: true }]
      ])
    });
    expect(pathProblems(path({ family: true }), families)).toEqual([]);
  });
});
