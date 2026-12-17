// The guide engine (guides spec GD-1, GD-2): one set of rules for every tool's guides. A guide is
// a few steps, each pointing at a real control (named by its `data-guide` id) with one short
// sentence. This file holds what every tool shares: the guide's shape and checks, moving
// through the steps, where the step's bubble goes, and what the device remembers. It has no
// words of its own (the words come from content/i18n) and no page code.

/** One step: the control it points at and the key of its sentence in content/i18n. */
export interface GuideStep {
  control: string;
  say: string;
}

/** A guide as stored in content/guides/<tool>/<id>.json (its id is the file's name). */
export interface GuideFile {
  /** tour: the first-time tour (GD-3); task: a How do I…? walkthrough (GD-4). */
  kind: 'tour' | 'task';
  /** The key of the guide's title in content/i18n. */
  title: string;
  /** The tool's stage the task belongs to (GD-7): shown from that stage on. 1 when left out. */
  stage?: number;
  /** A task that ends when the learner has done it (e.g. "wire": a wire is made). */
  done_when?: string;
  steps: GuideStep[];
  /**
   * A task's hint on a panel (GD-5): `at` is the panel's `data-guide` id, `say` the key of one
   * short line. The panel's ? shows the line, then Show me starts this task.
   */
  hint?: GuideHint;
}

export interface GuideHint {
  at: string;
  say: string;
}

export const GUIDE_STEPS = { min: 3, max: 8 } as const;
export const TASK_STEPS = { min: 3, max: 6 } as const;
export const STEP_WORDS = 25;
/** A hint is one line (GD-5). */
export const HINT_WORDS = 15;
export const STAGES = 4;
const KEY = /^[a-z]+(_[a-z]+)+$/;
const CONTROL = /^[a-z]+(-[a-z]+)*$/;

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Everything wrong with one guide (GD-2): the build fails on any of these. `controls` is every
 * `data-guide` id the tool has, `words` the English words, `events` what the tool can report.
 */
export function guideProblems(
  name: string,
  guide: GuideFile,
  controls: ReadonlySet<string>,
  words: Readonly<Record<string, string>>,
  events: ReadonlySet<string> = new Set()
): string[] {
  const problems: string[] = [];
  const say = (problem: string) => problems.push(`${name}: ${problem}`);
  const limits = guide.kind === 'task' ? TASK_STEPS : GUIDE_STEPS;
  if (guide.steps.length < limits.min || guide.steps.length > limits.max) {
    say(
      `has ${String(guide.steps.length)} steps; a ${guide.kind} has ${String(limits.min)} to ${String(limits.max)}`
    );
  }
  if (!KEY.test(guide.title) || words[guide.title] === undefined) {
    say(`title "${guide.title}" is not a word key in content/i18n`);
  }
  if (
    guide.stage !== undefined &&
    (!Number.isInteger(guide.stage) || guide.stage < 1 || guide.stage > STAGES)
  ) {
    say(`stage ${String(guide.stage)} is not 1 to ${String(STAGES)}`);
  }
  if (guide.done_when !== undefined && !events.has(guide.done_when)) {
    say(`done_when "${guide.done_when}" is not something the tool reports`);
  }
  if (guide.kind === 'tour' && guide.done_when !== undefined) say('a tour has no done_when');
  if (guide.hint !== undefined) {
    if (guide.kind === 'tour') say('a tour has no hint');
    if (!CONTROL.test(guide.hint.at) || !controls.has(guide.hint.at)) {
      say(`hint is at "${guide.hint.at}", which the tool has no data-guide for`);
    }
    const line = words[guide.hint.say];
    if (!KEY.test(guide.hint.say) || line === undefined)
      say(`hint: "${guide.hint.say}" is not a word key in content/i18n`);
    else if (wordCount(line) > HINT_WORDS)
      say(`hint has ${String(wordCount(line))} words; at most ${String(HINT_WORDS)}`);
  }
  guide.steps.forEach((step, i) => {
    const n = `step ${String(i + 1)}`;
    if (!CONTROL.test(step.control) || !controls.has(step.control)) {
      say(`${n} points at "${step.control}", which the tool has no data-guide for`);
    }
    const text = words[step.say];
    if (!KEY.test(step.say) || text === undefined)
      say(`${n}: "${step.say}" is not a word key in content/i18n`);
    else if (wordCount(text) > STEP_WORDS)
      say(`${n} has ${String(wordCount(text))} words; at most ${String(STEP_WORDS)}`);
  });
  return problems;
}

/** Every `data-guide="…"` id in a tool's source (its Svelte files), for the build check. */
export function guideControls(source: string): Set<string> {
  return new Set([...source.matchAll(/data-guide="([a-z-]+)"/g)].map((match) => match[1] ?? ''));
}

/** A guide ready for the page: its words already filled in. */
export interface PageGuide {
  id: string;
  kind: 'tour' | 'task';
  title: string;
  stage: number;
  done_when: string | null;
  steps: { control: string; say: string }[];
  /** The hint's panel and its line, words filled in (GD-5); null for none. */
  hint: GuideHint | null;
}

/** The task whose hint sits on a panel, if it is shown at this stage (GD-5, GD-7). */
export function hintAt(
  guides: readonly PageGuide[],
  at: string,
  stage: number
): PageGuide | undefined {
  return tasksAt(guides, stage).find((guide) => guide.hint?.at === at);
}

/** The tasks shown in How do I…? at a stage (GD-4, GD-7): those of that stage and earlier. */
export function tasksAt(guides: readonly PageGuide[], stage: number): PageGuide[] {
  return guides.filter((guide) => guide.kind === 'task' && guide.stage <= stage);
}

/** Moving through a guide: Back, Next and Skip (GD-1). `at === steps` means finished. */
export interface GuideRun {
  at: number;
  steps: number;
  ended: 'done' | 'skipped' | null;
}

export function startRun(steps: number): GuideRun {
  return { at: 0, steps, ended: null };
}

export function nextStep(run: GuideRun): GuideRun {
  if (run.ended) return run;
  const at = run.at + 1;
  return at >= run.steps ? { ...run, at: run.steps, ended: 'done' } : { ...run, at };
}

export function backStep(run: GuideRun): GuideRun {
  return run.ended ? run : { ...run, at: Math.max(0, run.at - 1) };
}

export function skipRun(run: GuideRun): GuideRun {
  return run.ended ? run : { ...run, ended: 'skipped' };
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a step's bubble goes (GD-1): below the control, else above, else beside it, never over it. */
export interface Placement {
  x: number;
  y: number;
  side: 'below' | 'above' | 'right' | 'left';
  /** Height the bubble must fit in (it scrolls inside when its words are longer). */
  maxHeight: number;
}

export function placeBubble(
  control: Box,
  bubble: { width: number; height: number },
  view: { width: number; height: number },
  gap = 8
): Placement {
  const width = Math.min(bubble.width, view.width - 2 * gap);
  const x = Math.min(
    Math.max(gap, control.x + control.width / 2 - width / 2),
    view.width - width - gap
  );
  const below = view.height - (control.y + control.height) - 2 * gap;
  const above = control.y - 2 * gap;
  if (below >= bubble.height)
    return { x, y: control.y + control.height + gap, side: 'below', maxHeight: below };
  if (above >= bubble.height)
    return { x, y: control.y - gap - bubble.height, side: 'above', maxHeight: above };
  const right = view.width - (control.x + control.width) - 2 * gap;
  const left = control.x - 2 * gap;
  const tall = view.height - 2 * gap;
  const y = Math.min(Math.max(gap, control.y), Math.max(gap, view.height - bubble.height - gap));
  if (right >= Math.min(bubble.width, 160)) {
    return { x: control.x + control.width + gap, y, side: 'right', maxHeight: tall };
  }
  if (left >= Math.min(bubble.width, 160)) {
    return {
      x: Math.max(gap, control.x - gap - Math.min(bubble.width, left)),
      y,
      side: 'left',
      maxHeight: tall
    };
  }
  // A control as big as the screen (a whole board): the roomier of above and below, scrolling.
  return below >= above
    ? { x, y: control.y + control.height + gap, side: 'below', maxHeight: Math.max(below, 0) }
    : { x, y: gap, side: 'above', maxHeight: Math.max(above, 0) };
}

/** The device remembers only that a tool's tour was seen or skipped (GD-3), nothing else. */
export function tourKey(tool: string): string {
  return `rfa-guide-tour:${tool}`;
}

/**
 * Starting a walkthrough from outside the tool (GD-10): the AI helper's *Show me* asks the tool
 * on the page to start one of its tasks. The tool listens with `onGuideAsk` and calls
 * `preventDefault()` to say it took the ask, so `askGuide` tells the caller whether anything
 * on the page could show it. Only a guide's id travels, never anything the learner typed.
 */
export const GUIDE_ASK_EVENT = 'rfa-guide-ask';

export interface GuideAsk {
  tool: string;
  id: string;
}

export function askGuide(target: EventTarget, ask: GuideAsk): boolean {
  const event = new CustomEvent<GuideAsk>(GUIDE_ASK_EVENT, {
    detail: { tool: ask.tool, id: ask.id },
    cancelable: true
  });
  return !target.dispatchEvent(event);
}

/** Listen for asks to start one of `tool`'s guides; returns the way to stop listening. */
export function onGuideAsk(
  target: EventTarget,
  tool: string,
  listener: (id: string) => void
): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<Partial<GuideAsk> | null>).detail;
    if (!detail || detail.tool !== tool || typeof detail.id !== 'string') return;
    if (!/^[a-z]+(-[a-z]+)*$/.test(detail.id)) return;
    event.preventDefault();
    listener(detail.id);
  };
  target.addEventListener(GUIDE_ASK_EVENT, handler);
  return () => target.removeEventListener(GUIDE_ASK_EVENT, handler);
}
