// The CAPS reference files (content/caps), loaded once for the build, Junior and the back office.
import foundation from '../../../content/caps/foundation.json';
import intermediate from '../../../content/caps/intermediate.json';
import senior from '../../../content/caps/senior.json';
import { capsCodeProblems, type CapsPhase } from './caps';

/** The raw files by phase name, for capsReferenceProblems. */
export const CAPS_FILES: Record<string, unknown> = { foundation, intermediate, senior };

/** Every phase, Grade R to 9. */
export const CAPS_PHASES = [foundation, intermediate, senior] as CapsPhase[];

/** Problems with an item's CAPS codes read with its grades, against the reference. */
export function capsProblems(codes: readonly string[], grades: readonly number[]): string[] {
  return capsCodeProblems(CAPS_PHASES, codes, grades);
}
