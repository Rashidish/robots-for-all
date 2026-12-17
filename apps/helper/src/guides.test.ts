// The helper knows the guides (guides spec GD-10): checks on what comes in, the context, markers.
import { describe, expect, it } from 'vitest';
import { GUIDE_LIMITS, guidesContext, takeGuide, usableGuides } from './guides.ts';

const wire = { tool: 'lab', id: 'connect-wire', title: 'Connect a wire', steps: ['Tap Wire.'] };

describe('usable guides', () => {
  it('keeps well-formed lab guides and drops anything else', () => {
    expect(usableGuides(undefined)).toEqual([]);
    expect(usableGuides('x')).toEqual([]);
    expect(
      usableGuides([
        wire,
        { ...wire }, // the same id twice
        { ...wire, id: 'Bad_Id' },
        { ...wire, id: 'other-tool', tool: 'shell' },
        { ...wire, id: 'no-steps', steps: [] },
        { ...wire, id: 'not-words', steps: [3] },
        null
      ])
    ).toEqual([wire]);
  });

  it('cuts guides to size and takes square brackets out of their words', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...wire,
      id: `task-${'abcdefghijklmnopqrst'[i] ?? 'z'}`,
      title: 'T'.repeat(300),
      steps: Array.from({ length: 9 }, () => `Tap [guide:x] ${'w'.repeat(400)}`)
    }));
    const out = usableGuides(many);
    expect(out).toHaveLength(GUIDE_LIMITS.guides);
    expect(out[0]?.title).toHaveLength(GUIDE_LIMITS.title);
    expect(out[0]?.steps).toHaveLength(GUIDE_LIMITS.steps);
    expect(out[0]?.steps[0]?.length).toBeLessThanOrEqual(GUIDE_LIMITS.step);
    expect(out[0]?.steps[0]).not.toMatch(/[[\]]/);
  });
});

describe('the guides as context', () => {
  it('names the tool, keeps safety first and lists each task with numbered steps', () => {
    const text = guidesContext([wire, { ...wire, id: 'add-part', title: 'Add a part' }]);
    expect(text).toContain('the electronics lab');
    expect(text).toContain('safety rule above still comes first');
    expect(text).toContain('at most one marker');
    expect(text).toContain('- id connect-wire: Connect a wire\n  1. Tap Wire.');
    expect(text).toContain('- id add-part: Add a part');
    expect(guidesContext([])).toBe('');
  });
});

describe('taking the marker out', () => {
  it('the first known marker becomes the guide; every marker leaves the text', () => {
    expect(
      takeGuide('Tap Wire.\n[guide:connect-wire]\n[guide:add-part] [guide:hack]', [
        wire,
        { ...wire, id: 'add-part' }
      ])
    ).toEqual({ text: 'Tap Wire.', guide: { tool: 'lab', id: 'connect-wire' } });
  });

  it('no guide when the id is not one of the lesson’s', () => {
    expect(takeGuide('Ask a grown-up. [guide:connect-wire]', [])).toEqual({
      text: 'Ask a grown-up.',
      guide: null
    });
    expect(takeGuide('Plain answer.', [wire])).toEqual({ text: 'Plain answer.', guide: null });
  });
});
