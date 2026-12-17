// The lab shows less at first (guides spec GD-7): four stages, each showing more of the tool.
// 1: one view and a few parts; 2: all three views, the parts library, the meter and the
// micro:bit; 3: the serial window and snapshots; 4: extension boards and other controllers.
// A lesson sets its stage (`lab_stage`; none means everything); outside lessons the lab follows
// the highest stage this device has reached in a lesson, and anyone can choose Show everything.
// Only numbers are kept on the device; nothing is sent anywhere.
import type { PartKind } from '../../../../packages/circuit/src/parts';

export const LAB_STAGES = 4;
export const STAGE_KEY = 'rfa-lab-stage';
export const EVERYTHING_KEY = 'rfa-lab-everything';

/** The few parts at stage 1: a battery, a resistor, an LED, a switch and a button. */
export const FIRST_PARTS: readonly PartKind[] = ['battery', 'resistor', 'led', 'switch', 'button'];
/** Parts that come with the micro:bit (stage 2) and with extension boards (stage 4). */
const BOARD_PARTS: readonly PartKind[] = ['microbit'];
const EXTENSION_PARTS: readonly PartKind[] = ['motor-driver'];

export interface StageShows {
  /** The view switch (else the lab stays in one view). */
  views: boolean;
  library: boolean;
  meter: boolean;
  microbit: boolean;
  serial: boolean;
  snapshots: boolean;
  extensions: boolean;
}

export function stageShows(stage: number): StageShows {
  return {
    views: stage >= 2,
    library: stage >= 2,
    meter: stage >= 2,
    microbit: stage >= 2,
    serial: stage >= 3,
    snapshots: stage >= 3,
    extensions: stage >= 4
  };
}

/** The parts in the tray at a stage. */
export function trayAt(tray: readonly PartKind[], stage: number): PartKind[] {
  const shows = stageShows(stage);
  return tray.filter((kind) =>
    stage === 1
      ? FIRST_PARTS.includes(kind)
      : (shows.microbit || !BOARD_PARTS.includes(kind)) &&
        (shows.extensions || !EXTENSION_PARTS.includes(kind))
  );
}

const clamp = (n: number) => Math.min(LAB_STAGES, Math.max(1, Math.round(n)));

/** A number from storage, or null. */
export function readStage(raw: string | null): number | null {
  const n = Number(raw);
  return raw !== null && Number.isFinite(n) && n >= 1 ? clamp(n) : null;
}

/**
 * The stage the lab opens at: a lesson's own, else Show everything, else the highest stage this
 * device reached in a lesson, else 1.
 */
export function labStage(
  lesson: number | null,
  everything: boolean,
  reached: number | null
): number {
  if (lesson !== null) return clamp(lesson);
  if (everything) return LAB_STAGES;
  return reached ?? 1;
}

/** After a lesson's lab opens: the highest stage reached, kept on the device. */
export function reach(reached: number | null, lesson: number): number {
  return Math.max(reached ?? 1, clamp(lesson));
}
