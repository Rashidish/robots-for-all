// The files a typed program needs on a real Pico or ESP32 (NG-g2b4b, ADR-0030 point 2), or why it
// can't go: main.py as typed, plus rfa_robot.py made from the board's robot profile when it uses
// the robot calls, and microbit.py (sleep and running_time only) when it imports from microbit, so
// a level's program needs no change. Anything else only the micro:bit has is named, never faked.
import {
  BOARD_MICROBIT_NAMES,
  BOARD_MICROBIT_PY,
  type Profile,
  rfaRobotPy
} from '../../../../packages/robots/src/index';

/** micro:bit modules a Pico or ESP32 hasn't got at all. */
export const MICROBIT_ONLY_MODULES = ['radio', 'music', 'speech', 'audio', 'log', 'power'];

/** Names `from microbit import *` brings in that these boards haven't got. */
const MICROBIT_ONLY_NAMES =
  /\b(display|button_[ab]|pin_logo|pin_speaker|pin\d+|accelerometer|compass|microphone|speaker|Image|Sound|SoundEvent|temperature|set_volume|panic|reset|uart|spi|i2c)\b/;

export type BoardFiles =
  | { files: Record<string, string> }
  /** What stops it: a module or a name only the micro:bit has (or one of our own micro:bit modules). */
  | { needs: string };

/** The program with its comments and strings blanked, so a word in them doesn't count. */
function codeOnly(code: string): string {
  return code
    .replace(/("""|''')[\s\S]*?\1/g, '""')
    .replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, '""')
    .replace(/#.*$/gm, '');
}

/**
 * The board's files for this program. `own` lists our other modules the program imports (from
 * filesFor, e.g. game): they are written for the micro:bit, so they stop it.
 */
export function boardFiles(main: string, profile: Profile | null, own: string[] = []): BoardFiles {
  const code = codeOnly(main);
  const files: Record<string, string> = { 'main.py': main };
  for (const m of code.matchAll(/^\s*(?:import\s+([\w.]+)|from\s+([\w.]+)\s+import\s+(.+))$/gm)) {
    const mod = (m[1] ?? m[2] ?? '').split('.')[0] ?? '';
    if (MICROBIT_ONLY_MODULES.includes(mod)) return { needs: mod };
    if (mod === 'rfa_robot') {
      if (!profile) return { needs: mod };
      files['rfa_robot.py'] = rfaRobotPy(profile);
    }
    if (mod === 'microbit') {
      files['microbit.py'] = BOARD_MICROBIT_PY;
      const names = (m[3] ?? '').replace(/[()]/g, '').split(',');
      for (const raw of names) {
        const name = raw.trim().split(/\s+as\s+/)[0] ?? '';
        if (name && name !== '*' && !(BOARD_MICROBIT_NAMES as readonly string[]).includes(name))
          return { needs: name };
      }
    }
  }
  if (files['microbit.py']) {
    const only = code.match(MICROBIT_ONLY_NAMES);
    if (only) return { needs: only[1] ?? only[0] };
    for (const m of code.matchAll(/\bmicrobit\.(\w+)/g)) {
      const name = m[1] ?? '';
      if (!(BOARD_MICROBIT_NAMES as readonly string[]).includes(name)) return { needs: name };
    }
  }
  const other = own.find((name) => name !== 'rfa_robot');
  return other ? { needs: other } : { files };
}
