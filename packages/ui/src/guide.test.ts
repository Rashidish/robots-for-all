import { describe, expect, it } from 'vitest';
import {
  backStep,
  guideControls,
  guideProblems,
  type GuideFile,
  nextStep,
  placeBubble,
  skipRun,
  startRun,
  tasksAt,
  wordCount
} from './guide';

const words = {
  guide_lab_tour_title: 'Find your way round the lab',
  guide_lab_tour_tray: 'Pick a part here.',
  guide_lab_tour_views: 'Switch views here.',
  guide_lab_tour_long: Array.from({ length: 26 }, () => 'word').join(' ')
};
const controls = new Set(['tray', 'views', 'board']);
const tour = (steps: GuideFile['steps'], extra: Partial<GuideFile> = {}): GuideFile => ({
  kind: 'tour',
  title: 'guide_lab_tour_title',
  steps,
  ...extra
});
const ok = { control: 'tray', say: 'guide_lab_tour_tray' };

describe('guide checks (GD-2)', () => {
  it('passes a good guide', () => {
    expect(guideProblems('lab/tour', tour([ok, ok, ok]), controls, words)).toEqual([]);
  });

  it('fails a control the tool does not have (a renamed control fails the build)', () => {
    const problems = guideProblems(
      'lab/tour',
      tour([ok, ok, { control: 'parts-tray', say: 'guide_lab_tour_tray' }]),
      controls,
      words
    );
    expect(problems.join()).toMatch(/step 3 points at "parts-tray"/);
  });

  it('fails too few or too many steps, with tasks held to 3–6', () => {
    expect(guideProblems('x', tour([ok, ok]), controls, words).join()).toMatch(/2 steps/);
    expect(
      guideProblems('x', tour(Array.from({ length: 9 }, () => ok)), controls, words).join()
    ).toMatch(/9 steps/);
    expect(
      guideProblems(
        'x',
        tour(
          Array.from({ length: 7 }, () => ok),
          { kind: 'task' }
        ),
        controls,
        words
      ).join()
    ).toMatch(/3 to 6/);
  });

  it('fails a missing word key and a step over 25 words', () => {
    const problems = guideProblems(
      'x',
      tour([
        ok,
        ok,
        { control: 'views', say: 'guide_lab_tour_gone' },
        { control: 'views', say: 'guide_lab_tour_long' }
      ]),
      controls,
      words
    );
    expect(problems.join()).toMatch(/step 3: "guide_lab_tour_gone"/);
    expect(problems.join()).toMatch(/step 4 has 26 words/);
  });

  it('checks the stage and what a task waits for', () => {
    const task = tour([ok, ok, ok], { kind: 'task', stage: 5, done_when: 'wire' });
    expect(guideProblems('x', task, controls, words).join()).toMatch(/stage 5/);
    expect(guideProblems('x', task, controls, words).join()).toMatch(/done_when "wire"/);
    expect(guideProblems('x', { ...task, stage: 2 }, controls, words, new Set(['wire']))).toEqual(
      []
    );
  });

  it('reads the data-guide ids in a tool', () => {
    expect([...guideControls('<div data-guide="tray"></div><b data-guide="run-stop">')]).toEqual([
      'tray',
      'run-stop'
    ]);
  });

  it('counts words', () => {
    expect(wordCount('  Pick a  part here. ')).toBe(4);
  });
});

describe('moving through a guide (GD-1)', () => {
  it('goes forward and back, and ends on the last Next', () => {
    let run = startRun(3);
    run = backStep(run);
    expect(run.at).toBe(0);
    run = nextStep(nextStep(run));
    expect(run.at).toBe(2);
    run = backStep(run);
    expect(run.at).toBe(1);
    run = nextStep(nextStep(run));
    expect(run.ended).toBe('done');
    expect(nextStep(run)).toBe(run);
  });

  it('skips', () => {
    expect(skipRun(startRun(3)).ended).toBe('skipped');
  });
});

describe('How do I…? at a stage (GD-4, GD-7)', () => {
  it('shows tasks of the stage and earlier, never the tour', () => {
    const g = (id: string, kind: 'tour' | 'task', stage: number) => ({
      id,
      kind,
      title: id,
      stage,
      done_when: null,
      steps: []
    });
    const list = tasksAt([g('tour', 'tour', 1), g('a', 'task', 1), g('b', 'task', 3)], 2);
    expect(list.map((x) => x.id)).toEqual(['a']);
  });
});

describe('where the bubble goes (GD-1: never over the control)', () => {
  const view = { width: 360, height: 640 };
  const bubble = { width: 300, height: 120 };
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it('goes below a control near the top', () => {
    const control = { x: 20, y: 40, width: 100, height: 40 };
    const place = placeBubble(control, bubble, view);
    expect(place.side).toBe('below');
    expect(overlaps(control, { x: place.x, y: place.y, ...bubble })).toBe(false);
    expect(place.x).toBeGreaterThanOrEqual(8);
    expect(place.x + bubble.width).toBeLessThanOrEqual(352);
  });

  it('goes above a control near the bottom', () => {
    const control = { x: 200, y: 560, width: 120, height: 40 };
    const place = placeBubble(control, bubble, view);
    expect(place.side).toBe('above');
    expect(overlaps(control, { x: place.x, y: place.y, ...bubble })).toBe(false);
  });

  it('keeps clear of a control that fills the screen, scrolling inside', () => {
    const control = { x: 0, y: 100, width: 360, height: 480 };
    const place = placeBubble(control, bubble, view);
    expect(place.maxHeight).toBeLessThan(bubble.height);
    expect(
      overlaps(control, { x: place.x, y: place.y, width: bubble.width, height: place.maxHeight })
    ).toBe(false);
  });
});
