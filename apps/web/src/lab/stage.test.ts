import { describe, expect, it } from 'vitest';
import { labStage, reach, readStage, stageShows, trayAt } from './stage';
import { TRAY } from './layout';

describe('lab stages (GD-7)', () => {
  it('stage 1 shows one view and a few parts', () => {
    expect(stageShows(1)).toEqual({
      views: false,
      library: false,
      meter: false,
      microbit: false,
      serial: false,
      snapshots: false,
      extensions: false
    });
    expect(trayAt(TRAY, 1)).toEqual(['battery', 'resistor', 'led', 'switch', 'button']);
  });

  it('more at each stage, everything at 4', () => {
    expect(stageShows(2).views && stageShows(2).library && !stageShows(2).serial).toBe(true);
    expect(trayAt(TRAY, 2)).toContain('microbit');
    expect(trayAt(TRAY, 2)).not.toContain('motor-driver');
    expect(stageShows(3).snapshots && stageShows(3).serial && !stageShows(3).extensions).toBe(true);
    expect(trayAt(TRAY, 4)).toEqual([...TRAY]);
  });

  it("a lesson's stage wins; then Show everything; then what the device reached", () => {
    expect(labStage(2, true, 3)).toBe(2);
    expect(labStage(null, true, 1)).toBe(4);
    expect(labStage(null, false, 3)).toBe(3);
    expect(labStage(null, false, null)).toBe(1);
  });

  it('keeps the highest stage reached, from clean numbers only', () => {
    expect(reach(3, 2)).toBe(3);
    expect(reach(null, 2)).toBe(2);
    expect(readStage('3')).toBe(3);
    expect(readStage('9')).toBe(4);
    expect(readStage('nope')).toBeNull();
    expect(readStage(null)).toBeNull();
  });
});
