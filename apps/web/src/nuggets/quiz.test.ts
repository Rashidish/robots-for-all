// Quiz Nuggets in Cyber, AI Lab and teacher courses (nuggets NG-i2b, NG-i3): the format and its refusals, the three goals
// for a quiz, the mixed-up order, and every quiz Nugget in content/nuggets being complete.
import { describe, expect, it } from 'vitest';
import {
  addQuizRun,
  countsForPoints,
  isQuizFile,
  mixed,
  quizKey,
  quizNuggetProblems,
  quizNuggetSchema,
  QUIZ_MIXED,
  QUIZ_OWN,
  recordQuizRun,
  type QuizNuggetKnown
} from './quiz';
import { EMPTY, goalsReached, starsOf } from './progress';
import { allNuggetProblems, courseModuleLists, getQuizNuggets } from './load';

const good = {
  id: 'spot-it',
  tool: 'cyber',
  topic: 'fake-giveaways',
  questions: [
    { choices: 3, answer: 1 },
    { choices: 2, answer: 0 }
  ],
  band: '3-4',
  caps: [],
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

const words: Record<string, string> = {
  nugget_spot_it_title: 'Spot it',
  nugget_spot_it_goal: 'Answer the questions.',
  nugget_spot_it_tip: 'A short tip.'
};
for (const [q, n] of [
  [0, 3],
  [1, 2]
] as const) {
  words[quizKey('spot-it', q, null)] = 'Question?';
  for (let c = 0; c < n; c++) words[quizKey('spot-it', q, c)] = 'A choice';
}

const known: QuizNuggetKnown = {
  folder: 'spot-it',
  topics: {
    cyber: new Map([['fake-giveaways', { published: false }]]),
    ai: new Map(),
    course: new Map([
      [
        'virtual-robot',
        { published: true, courses: [{ id: 'crr-intermediate', published: false }] }
      ],
      ['not-in-a-course', { published: false, courses: [] }]
    ])
  },
  words,
  caps: () => []
};

describe('the quiz Nugget format (NG-1, NG-i2b)', () => {
  it('accepts a good quiz Nugget and tells it from the others', () => {
    expect(quizNuggetProblems(good, known)).toEqual([]);
    expect(isQuizFile(good)).toBe(true);
    expect(isQuizFile({ ...good, tool: 'ai' })).toBe(true);
    expect(isQuizFile({ ...good, tool: 'machines' })).toBe(false);
  });

  it('names its words with letters only, as i18n keys must be', () => {
    expect(quizKey('spot-it', 0, null)).toBe('nugget_spot_it_q_one');
    expect(quizKey('spot-it', 2, 1)).toBe('nugget_spot_it_q_three_choice_two');
    expect(quizKey('spot-it', 2, 1)).toMatch(/^[a-z]+(_[a-z]+)+$/);
  });

  it.each([
    ['a topic that does not exist', { ...good, topic: 'nowhere' }, 'not found in content/cyber'],
    ['a topic from the other tool', { ...good, tool: 'ai' }, 'not found in content/ai'],
    ['one question', { ...good, questions: [{ choices: 2, answer: 0 }] }, 'questions'],
    [
      'an answer that is not a choice',
      {
        ...good,
        questions: [
          { choices: 2, answer: 2 },
          { choices: 2, answer: 0 }
        ]
      },
      'one of the choices'
    ],
    [
      'a missing choice word',
      {
        ...good,
        questions: [
          { choices: 4, answer: 1 },
          { choices: 2, answer: 0 }
        ]
      },
      'nugget_spot_it_q_one_choice_four'
    ],
    ['a published quiz nobody reviewed', { ...good, status: 'published' }, 'reviewed_by'],
    ['an unknown field', { ...good, locked: true }, 'locked']
  ])('refuses %s', (_name, raw, problem) => {
    expect(quizNuggetProblems(raw, known).join('\n')).toContain(problem);
  });

  it('a published quiz uses only a published topic', () => {
    const raw = { ...good, status: 'published', reviewed_by: 'A Reviewer' };
    expect(quizNuggetProblems(raw, known).join('\n')).toContain('"fake-giveaways" is not');
  });

  it('has nothing that could lock a Nugget (NG-5: never a gate)', () => {
    for (const f of Object.keys(quizNuggetSchema.shape))
      expect(f).not.toMatch(/lock|gate|unlock|requires|prerequisite/);
  });
});

describe('course Nuggets for teachers (NG-8, NG-i3)', () => {
  const course = { ...good, tool: 'course', topic: 'virtual-robot', band: 'teachers' };

  it('accepts a quiz about a course module, for teachers', () => {
    expect(quizNuggetProblems(course, known)).toEqual([]);
    expect(isQuizFile(course)).toBe(true);
  });

  it.each([
    ['a module that does not exist', { ...course, topic: 'nowhere' }, 'content/courses/modules'],
    ['a band other than teachers', { ...course, band: '5-6' }, 'band must be "teachers"'],
    ['a module in no course', { ...course, topic: 'not-in-a-course' }, 'in no course'],
    [
      'a published one whose module is in no published course',
      { ...course, status: 'published', reviewed_by: 'A Reviewer' },
      'in a published course'
    ]
  ])('refuses %s', (_name, raw, problem) => {
    expect(quizNuggetProblems(raw, known).join('\n')).toContain(problem);
  });

  it('is practice: never counts towards SACE PD points until SACE confirms (NG-8)', () => {
    expect(countsForPoints({ tool: 'course' })).toBe(false);
    for (const f of Object.keys(quizNuggetSchema.shape)) expect(f).not.toMatch(/point|sace|pd/);
  });
});

describe('the three goals of a quiz (NG-3)', () => {
  const goals = { world: QUIZ_OWN, maps: [QUIZ_MIXED] };

  it('right at the first go, then right with the choices mixed: three stars', () => {
    const one = addQuizRun(EMPTY, { right: true, mixed: false });
    expect(goalsReached(one, goals)).toEqual({ works: true, short: true, everyMap: false });
    const two = addQuizRun(one, { right: true, mixed: true });
    expect(starsOf(two, goals)).toBe(3);
  });

  it('right only at the second go misses the first-go star, and goals stay reached', () => {
    const wrong = addQuizRun(EMPTY, { right: false, mixed: false });
    expect(starsOf(wrong, goals)).toBe(0);
    const right = addQuizRun(wrong, { right: true, mixed: false });
    expect(goalsReached(right, goals)).toEqual({ works: true, short: false, everyMap: false });
    const again = addQuizRun(right, { right: false, mixed: true });
    expect(again.works).toBe(true);
    expect(again.maps).not.toContain(QUIZ_MIXED);
  });

  it('keeps the go on the phone with the other Nuggets', () => {
    const kept = new Map<string, string>();
    const store = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v)
    };
    recordQuizRun(store, 'spot-it', { right: true, mixed: false });
    expect(JSON.parse(kept.get('rfa-nuggets') ?? '{}')['spot-it'].works).toBe(true);
  });

  it('mixes the choices into a new order with nothing lost', () => {
    let seed = 0.1;
    const random = () => (seed = (seed * 7.3) % 1);
    for (let i = 0; i < 20; i++) {
      const out = mixed([0, 1, 2], random);
      expect([...out].sort()).toEqual([0, 1, 2]);
      expect(out).not.toEqual([0, 1, 2]);
    }
    expect(mixed([0])).toEqual([0]);
  });
});

describe('the quiz Nuggets in content/nuggets', () => {
  it('there are some in each tool, with every word and no problems', () => {
    expect(allNuggetProblems()).toEqual([]);
    const all = getQuizNuggets();
    expect(all.filter((n) => n.tool === 'cyber').length).toBeGreaterThanOrEqual(2);
    expect(all.filter((n) => n.tool === 'ai').length).toBeGreaterThanOrEqual(2);
    const course = all.filter((n) => n.tool === 'course');
    expect(course.length).toBeGreaterThanOrEqual(4);
    for (const n of course) expect(n.band).toBe('teachers');
  });

  it('every course has a practice Nugget about one of its modules', () => {
    const modules = new Set(
      getQuizNuggets()
        .filter((n) => n.tool === 'course')
        .map((n) => n.topic)
    );
    for (const id of ['crr-foundation', 'crr-intermediate', 'crr-senior', 'ai-robotics']) {
      const listed = courseModuleLists()[id] ?? [];
      expect(
        listed.some((m) => modules.has(m)),
        id
      ).toBe(true);
    }
  });
});
