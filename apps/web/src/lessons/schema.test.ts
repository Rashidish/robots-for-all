import { describe, expect, it } from 'vitest';
import { checkLinks, checkPrimm, gradesText, isVisible, lessonSchema } from './schema';

const valid = {
  id: 'p1-crank-01',
  title: 'Crank-powered waving rhino',
  phase: 1,
  grades: [3, 4],
  mechanism: 'crank',
  history: 'Cars were started by turning a hand crank until 1912.',
  syllabus_links: [{ subject: 'Natural Sciences and Technology', topic: 'Mechanical systems' }],
  duration_minutes: 45,
  cost_estimate_zar: 15,
  parts: [{ item: 'cardboard', qty: 1, substitute: 'cereal-box card' }],
  outcomes: ['Explain what a crank does', 'Build a working crank'],
  safety: { adult_help: false, notes: ['Use safety scissors'] },
  assessment: ['I can point to the crank', 'I can explain the motion', 'I can fix a stuck crank'],
  templates: ['rhino-parts'],
  status: 'draft',
  ai_generated: true,
  reviewed_by: null
};

const primmBody = '## Predict\nx\n## Run\nx\n## Investigate\nx\n## Modify\nx\n## Make\nx\n';

describe('lesson front matter', () => {
  it('accepts a valid draft', () => {
    expect(lessonSchema.safeParse(valid).success).toBe(true);
  });

  it('defaults Phase 2 fields and checks their values', () => {
    const parsed = lessonSchema.parse(valid);
    expect(parsed.starter_program).toBeNull();
    expect(parsed.hardware).toBe('none');
    expect(
      lessonSchema.safeParse({
        ...valid,
        starter_program: 'blink-heart',
        hardware: 'microbit-motor'
      }).success
    ).toBe(true);
    expect(lessonSchema.safeParse({ ...valid, starter_program: '../x' }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...valid, hardware: 'arduino' }).success).toBe(false);
    expect(parsed.world).toBeNull();
    expect(lessonSchema.safeParse({ ...valid, world: 'dark-tunnel' }).success).toBe(true);
    expect(lessonSchema.safeParse({ ...valid, world: '../x' }).success).toBe(false);
  });

  it('takes family roles: one to four jobs for each (LW-18)', () => {
    expect(lessonSchema.parse(valid).family).toBeNull();
    const family = { younger: ['Colour the rhino', 'Turn the crank'], older: ['Cut the parts'] };
    expect(lessonSchema.parse({ ...valid, family }).family).toEqual(family);
    expect(lessonSchema.safeParse({ ...valid, family: { ...family, older: [] } }).success).toBe(
      false
    );
    expect(lessonSchema.safeParse({ ...valid, family: { younger: ['Colour it'] } }).success).toBe(
      false
    );
  });

  it('takes the Python pathway track and stage (PY-1)', () => {
    const parsed = lessonSchema.parse(valid);
    expect(parsed.track).toBe('blocks');
    expect(parsed.stage).toBeNull();
    const python = {
      ...valid,
      id: 'p2-pyread-01',
      phase: 2,
      starter_program: 'hello',
      track: 'python',
      stage: 1
    };
    expect(lessonSchema.safeParse(python).success).toBe(true);
    expect(lessonSchema.safeParse({ ...python, stage: null }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...python, stage: 5 }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...python, starter_program: null }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...python, phase: 1 }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...valid, stage: 2 }).success).toBe(false);
  });

  it('rejects a published lesson nobody reviewed', () => {
    const result = lessonSchema.safeParse({ ...valid, status: 'published' });
    expect(result.success).toBe(false);
  });

  it('accepts a published lesson that was reviewed and build-tested', () => {
    const result = lessonSchema.safeParse({
      ...valid,
      status: 'published',
      reviewed_by: 'T. Mokoena',
      build_tested_by: 'Robotics club, 22 Nov'
    });
    expect(result.success).toBe(true);
  });

  it('rejects a published lesson nobody built from the instructions', () => {
    const result = lessonSchema.safeParse({
      ...valid,
      status: 'published',
      reviewed_by: 'T. Mokoena'
    });
    expect(result.success).toBe(false);
  });

  it('fills sensible defaults for links and build testing', () => {
    const result = lessonSchema.parse(valid);
    expect(result.prerequisites).toEqual([]);
    expect(result.next).toBeNull();
    expect(result.build_tested_by).toBeNull();
  });

  it.each([
    ['bad id', { id: 'rhino' }],
    ['phase 4', { phase: 4 }],
    ['no parts', { parts: [] }],
    ['template with a file extension', { templates: ['rhino.svg'] }],
    ['unknown status', { status: 'live' }],
    ['one outcome', { outcomes: ['Only one outcome here'] }],
    ['no safety notes', { safety: { adult_help: false, notes: [] } }],
    ['assessment not "I can"', { assessment: ['Knows cranks', 'Builds', 'Explains'] }],
    ['two assessment items', { assessment: ['I can a', 'I can b'] }],
    ['link to itself', { next: 'p1-crank-01' }],
    ['bad next id', { next: 'gears' }]
  ])('rejects %s', (_name, change) => {
    expect(lessonSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

describe('PRIMM structure', () => {
  it('passes when all five steps are present in order', () => {
    expect(checkPrimm(primmBody)).toEqual([]);
  });

  it('reports a missing step', () => {
    expect(checkPrimm(primmBody.replace('## Modify', '## Change'))).toEqual([
      'Missing "## Modify" heading'
    ]);
  });

  it('reports steps out of order', () => {
    const swapped = '## Run\n## Predict\n## Investigate\n## Modify\n## Make\n';
    expect(checkPrimm(swapped)).toHaveLength(1);
  });
});

describe('Junior lessons (Grades R–2, spec junior.md §9 step 3)', () => {
  const junior = {
    ...valid,
    id: 'j-robot-01',
    phase: 0,
    grades: [0],
    mechanism: 'directions',
    history: "The word 'robot' was first used in a play in 1920.",
    templates: [],
    junior_missions: ['bee-first-steps'],
    caps: ['R.1', 'D.1']
  };

  it('accepts phase 0 with Grade R and a mission', () => {
    expect(lessonSchema.safeParse(junior).success).toBe(true);
    const check = ['bee-where-it-stops', 'rhino-shortest-way', 'bus-wrong-arrow'];
    expect(lessonSchema.safeParse({ ...junior, junior_check: check }).success).toBe(true);
    expect(gradesText([0, 1])).toBe('R–1');
    expect(gradesText([3, 4])).toBe('3–4');
  });

  it.each([
    ['a Junior id on another phase', { ...valid, id: 'j-robot-01' }],
    ['a Junior lesson with a p1 id', { ...junior, id: 'p1-robot-01' }],
    ['Grade R outside Junior', { ...valid, grades: [0, 3] }],
    ['a Junior lesson for Grade 3', { ...junior, grades: [2, 3] }],
    ['a Junior lesson with no mission', { ...junior, junior_missions: [] }],
    ['missions on a Phase 1 lesson', { ...valid, junior_missions: ['bee-first-steps'] }],
    ['a Junior lesson with no CAPS codes', { ...junior, caps: [] }],
    ['an unknown code', { ...junior, caps: ['R.9'] }],
    ['a Junior lesson asking for typed notes', { ...junior, evidence: { notes: 'optional' } }],
    [
      'a picture check of two missions',
      { ...junior, junior_check: ['bus-wrong-arrow', 'bee-to-flower'] }
    ],
    [
      'a picture check repeating a mission',
      { ...junior, junior_check: ['bus-wrong-arrow', 'bus-wrong-arrow', 'bee-to-flower'] }
    ],
    [
      "a picture check using the lesson's own mission",
      { ...junior, junior_check: ['bee-first-steps', 'bus-wrong-arrow', 'bee-to-flower'] }
    ],
    [
      'a picture check on a Phase 1 lesson',
      { ...valid, junior_check: ['bee-first-steps', 'bus-wrong-arrow', 'bee-to-flower'] }
    ]
  ])('rejects %s', (_name, lesson) => {
    expect(lessonSchema.safeParse(lesson).success).toBe(false);
  });

  it('has four steps: Predict, Run, Try, Make', () => {
    const body = '## Predict\nx\n## Run\nx\n## Try\nx\n## Make\nx\n## Teacher notes\nx\n';
    expect(checkPrimm(body, 0)).toEqual([]);
    expect(checkPrimm(primmBody, 0)).toEqual([
      'Missing "## Try" heading',
      '"## Investigate" isn\'t a step of this lesson\'s phase',
      '"## Modify" isn\'t a step of this lesson\'s phase'
    ]);
    expect(checkPrimm(body)).toContain('"## Try" isn\'t a step of this lesson\'s phase');
  });
});

describe('draft visibility', () => {
  it('always shows published lessons', () => {
    expect(isVisible({ status: 'published' }, false)).toBe(true);
  });

  it('hides drafts and lessons in review in production', () => {
    expect(isVisible({ status: 'draft' }, false)).toBe(false);
    expect(isVisible({ status: 'in_review' }, false)).toBe(false);
  });

  it('shows drafts on preview builds', () => {
    expect(isVisible({ status: 'draft' }, true)).toBe(true);
  });
});

describe('links between lessons', () => {
  const existing = new Set(['p1-crank-01', 'p1-lever-01']);

  it('accepts links to lessons that exist', () => {
    expect(checkLinks({ prerequisites: ['p1-lever-01'], next: null }, existing)).toEqual([]);
  });

  it('reports links to lessons that do not exist', () => {
    expect(checkLinks({ prerequisites: ['p1-gear-01'], next: 'p1-cam-01' }, existing)).toEqual([
      'links to "p1-gear-01", which doesn\'t exist',
      'links to "p1-cam-01", which doesn\'t exist'
    ]);
  });
});

describe('evidence (submissions spec §3, FR-S2)', () => {
  const evidence = {
    code: 'required',
    photos: { min: 1, max: 3, shots: ['whole', 'gear-train'] },
    notes: 'optional',
    shot_names: { 'gear-train': 'The gears turning' }
  };

  it('is optional, and takes what to hand in with guided shots', () => {
    expect(lessonSchema.parse(valid).evidence).toBeNull();
    const parsed = lessonSchema.parse({ ...valid, evidence, starter_program: 'blink-heart' });
    expect(parsed.evidence).toEqual({ ...evidence, answer_sheet: 'off', circuit: 'off' });
  });

  it.each([
    ['nothing to hand in', { code: 'off' }],
    ['more photos than five', { photos: { min: 1, max: 6 } }],
    ['min above max', { photos: { min: 3, max: 2 } }],
    ['a shot of its own with no name', { photos: { min: 1, max: 2, shots: ['gear-train'] } }],
    ['a name for a shot it does not use', { notes: 'required', shot_names: { top: 'Top' } }],
    ['the same shot twice', { photos: { min: 1, max: 2, shots: ['whole', 'whole'] } }],
    ['video (step S6)', { video: 'optional', notes: 'required' }],
    ['code with no starter program to open', { code: 'required' }],
    ['a circuit with no lab (EL-d3)', { circuit: 'required' }]
  ])('rejects %s', (_, e) => {
    expect(lessonSchema.safeParse({ ...valid, evidence: e }).success).toBe(false);
  });

  it('lab_view locks a lesson with a lab to one view (EL-16)', () => {
    const withLab = { ...valid, lab: 'led-resistor' };
    expect(lessonSchema.parse({ ...withLab, lab_view: 'board' }).lab_view).toBe('board');
    expect(lessonSchema.parse(withLab).lab_view).toBeNull();
    expect(lessonSchema.safeParse({ ...withLab, lab_view: 'sideways' }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...valid, lab_view: 'board' }).success).toBe(false);
  });

  it("a circuit from the lesson's lab, with at most 6 files in all (EL-d3)", () => {
    const withLab = { ...valid, lab: 'led-resistor' };
    expect(lessonSchema.safeParse({ ...withLab, evidence: { circuit: 'required' } }).success).toBe(
      true
    );
    expect(
      lessonSchema.safeParse({
        ...withLab,
        starter_program: 'blink-heart',
        evidence: { code: 'required', circuit: 'optional', photos: { min: 1, max: 5 } }
      }).success
    ).toBe(false);
  });
});
