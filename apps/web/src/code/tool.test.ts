import { describe, expect, it } from 'vitest';
import { toolbox } from '../../../../packages/blocks/src/index';
import {
  chipsFrom,
  nextRunState,
  resultTitle,
  showAllContents,
  swipeCloses,
  wrapFocus
} from './tool';

describe('the code editor as a tool (CE-R1)', () => {
  it('closes a sheet on a long pull or a quick flick down, never on a pull up', () => {
    expect(swipeCloses(-200, 100, 430)).toBe(false);
    expect(swipeCloses(20, 400, 430)).toBe(false);
    expect(swipeCloses(130, 900, 430)).toBe(true);
    expect(swipeCloses(60, 50, 430)).toBe(true);
    // A short sheet closes after a shorter pull.
    expect(swipeCloses(70, 900, 200)).toBe(true);
  });

  it('keeps focus inside a sheet: Tab from the last goes to the first, Shift+Tab back', () => {
    const items = ['close', 'name', 'download'];
    expect(wrapFocus(items, 'download', false)).toBe('close');
    expect(wrapFocus(items, 'name', false)).toBeNull();
    expect(wrapFocus(items, 'close', true)).toBe('download');
    expect(wrapFocus(items, 'name', true)).toBeNull();
    expect(wrapFocus(items, null, false)).toBe('close');
    expect(wrapFocus([], null, false)).toBeNull();
  });

  it('makes a chip for each category with blocks, Advanced giving its own', () => {
    const chips = chipsFrom(toolbox());
    const ids = chips.map((c) => c.id);
    expect(ids.slice(0, 3)).toEqual(['basic', 'input', 'music']);
    expect(ids).toContain('variables');
    expect(ids).toContain('extensions');
    expect(ids).toContain('functions');
    expect(ids).not.toContain('advanced');
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of chips) {
      expect(c.colour).toMatch(/^#[0-9a-f]{6}$/i);
      expect(c.label).toBe(`category_${c.id}`);
    }
    expect(chipsFrom(toolbox(['neopixel'])).map((c) => c.id)).toContain('neopixel');
  });

  it('lists every block under its category name for Show all', () => {
    const all = showAllContents(toolbox(), (k) => k.toUpperCase()) as {
      kind: string;
      text?: string;
    }[];
    expect(all[0]).toEqual({ kind: 'label', text: 'CATEGORY_BASIC' });
    expect(all.filter((i) => i.kind === 'label').map((i) => i.text)).toContain('CATEGORY_TEXT');
    expect(all.filter((i) => i.kind === 'block').length).toBeGreaterThan(30);
  });

  it('sums up the run in the robot world panel title', () => {
    let s = nextRunState('idle', { kind: 'start' });
    expect(s).toBe('running');
    s = nextRunState(s, { kind: 'runs', ok: true });
    expect(resultTitle(s, false)).toBe('code_result_works');
    s = nextRunState(s, { kind: 'goal', done: true });
    expect(resultTitle(s, false)).toBe('code_result_goal');
    // A goal isn't undone by the run check that comes after it.
    expect(nextRunState(s, { kind: 'runs', ok: true })).toBe('goal');
    expect(nextRunState('running', { kind: 'runs', ok: false })).toBe('stopped');
    expect(nextRunState('running', { kind: 'goal', done: false })).toBe('missed');
    expect(resultTitle('works', true)).toBe('code_result_checks');
    expect(resultTitle('stopped', true)).toBe('code_result_stopped');
    expect(resultTitle('idle', false)).toBe('code_result_idle');
  });
});
