// The printable cheat sheet of a tool's guides (guides spec GD-9).
import { describe, expect, it } from 'vitest';
import type { PageGuide } from '../../../../packages/ui/src/guide';
import { calloutAt, cheatSheet, missingControls, SHEET_LAYOUTS, sheetPath } from './sheet';

const guide = (id: string, kind: 'tour' | 'task', controls: string[]): PageGuide =>
  ({
    id,
    kind,
    title: `Guide ${id}`,
    steps: controls.map((control, i) => ({ control, say: `${id} step ${i + 1}` }))
  }) as unknown as PageGuide;

const lab = SHEET_LAYOUTS['lab'];
if (!lab) throw new Error('no lab layout');

describe('cheatSheet', () => {
  it('puts the tour first and numbers only the named controls, in reading order', () => {
    const sheet = cheatSheet(
      lab,
      [guide('add-part', 'task', ['board', 'tray']), guide('tour', 'tour', ['wire', 'help'])],
      (k) => `[${k}]`
    );
    expect(sheet.guides.map((g) => g.id)).toEqual(['tour', 'add-part']);
    // Reading order on the picture: help, tray, wire, board.
    expect(sheet.callouts.map((c) => [c.n, c.id])).toEqual([
      [1, 'help'],
      [2, 'tray'],
      [3, 'wire'],
      [4, 'board']
    ]);
    expect(sheet.callouts[0]?.name).toBe('[guide_sheet_control_help]');
    expect(sheet.guides[1]?.steps).toEqual([
      { n: 4, say: 'add-part step 1' },
      { n: 2, say: 'add-part step 2' }
    ]);
    expect(sheet.controls.find((c) => c.id === 'serial')?.n).toBeNull();
  });

  it('is empty with no live guide', () => {
    const sheet = cheatSheet(lab, [], (k) => k);
    expect(sheet.guides).toEqual([]);
    expect(sheet.callouts).toEqual([]);
  });

  it('gives a step on a control the picture lacks no number', () => {
    const sheet = cheatSheet(lab, [guide('x', 'task', ['nowhere'])], (k) => k);
    expect(sheet.guides[0]?.steps[0]?.n).toBeNull();
  });
});

describe('the lab picture', () => {
  it('has every control the lab guides point at', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = new URL('../../../../content/guides/lab/', import.meta.url);
    const named = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => {
        const g = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as {
          steps?: { control: string }[];
        };
        return (g.steps ?? []).map((s) => s.control);
      });
    expect(named.length).toBeGreaterThan(0);
    expect(missingControls(lab, named)).toEqual([]);
  });

  it('keeps every control inside the phone', () => {
    for (const c of lab.controls) {
      const [x, y, w, h] = c.box;
      expect(x >= 0 && y >= 0 && x + w <= lab.width && y + h <= lab.height).toBe(true);
    }
  });

  it('puts a callout inside its control', () => {
    expect(calloutAt([10, 20, 30, 4])).toEqual([16, 22]);
    expect(calloutAt([10, 20, 30, 40])).toEqual([16, 26]);
  });

  it('lives at /guides/<tool>/print/', () => {
    expect(sheetPath('lab')).toBe('/guides/lab/print/');
  });
});
