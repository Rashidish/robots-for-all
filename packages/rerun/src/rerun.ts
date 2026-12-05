// Rerun a learner's program (competitions CP-5a, CPT-2b): the simulator firmware runs main.py with
// our rfa_robot module on a virtual clock, the robot world (packages/sim) moves in step with it,
// and every robot call is kept with the 20 ms step it arrived before, exactly as the editor keeps
// them. Runs the same in a Worker, a browser Web Worker and Node, given the firmware.
import { SENSOR_NAMES } from '../../robots/src/index';
import {
  applyCall,
  type CallRecord,
  MAX_RECORDED_CALLS,
  Sim,
  type World
} from '../../sim/src/index';
import { type Clocked, conversions, HeadlessBoard, RunOver } from './board';
import type { RunInput } from './inputs';

/** The simulator firmware: its Emscripten factory (firmware.mjs) and compiled WebAssembly. */
export interface Firmware {
  createModule: (moduleArg: Record<string, unknown>) => Promise<FirmwareModule>;
  wasm: WebAssembly.Module;
}

interface FirmwareModule {
  cwrap: (
    name: string,
    ret: string | null,
    args: string[],
    opts?: { async?: boolean }
  ) => (...a: unknown[]) => unknown;
  _microbit_hal_gesture_callback: (g: number) => void;
}

export interface RerunOptions {
  world: World;
  /** main.py and our modules (rfa_robot.py), as the editor flashes them. */
  files: Record<string, string>;
  /** The random seed the on-screen micro:bit recorded for this run. */
  seed: number;
  /** What the learner pressed and moved during the run, with world times. */
  inputs?: readonly RunInput[];
  /** When the learner pressed Stop; without it the run goes on until the course ends. */
  endMs?: number;
  /** A one-motor cart (the program never drives the right motor). */
  oneMotor: boolean;
  /** Virtual time a busy loop costs per 256 bytecodes; the browser's yield is about 4 ms. */
  busyStepMs?: number;
  /** Most clock moves before giving up (a stand-in for processing time). */
  maxClockMoves?: number;
}

export type RerunResult =
  | { outcome: 'ran'; calls: CallRecord[]; endMs: number }
  | { outcome: 'not_rerun'; why: 'limit' | 'panic' | 'reset' | 'error'; detail?: string };

/** Longest run: the simulator's own limit (10 minutes). */
export const MAX_RUN_MS = 600_000;
export const DEFAULT_BUSY_STEP_MS = 4;
export const DEFAULT_MAX_CLOCK_MOVES = 3_000_000;
const ROBOT_CALLS = new Set(['motor_left', 'motor_right', 'stop', 'pen']);
const MAX_FS = 31.5 * 1024;

/** The firmware's flash: files by index, as jshal.js expects (Module.fs). */
class Flash {
  private files: ({ name: string; data: Uint8Array } | null)[] = [];
  private used = 0;
  constructor(initial: Record<string, string>) {
    const enc = new TextEncoder();
    for (const [name, text] of Object.entries(initial)) {
      this.write(this.create(name), enc.encode(text), true);
    }
  }
  find(name: string): number {
    return this.files.findIndex((f) => f?.name === name);
  }
  create(name: string): number {
    const at = this.find(name);
    if (at >= 0) {
      const f = this.files[at];
      if (f) {
        this.used -= f.data.length;
        f.data = new Uint8Array(0);
      }
      return at;
    }
    const free = this.files.indexOf(null);
    const file = { name, data: new Uint8Array(0) };
    if (free >= 0) {
      this.files[free] = file;
      return free;
    }
    this.files.push(file);
    return this.files.length - 1;
  }
  name(idx: number): string | undefined {
    return idx >= this.files.length ? undefined : (this.files[idx]?.name ?? '');
  }
  size(idx: number): number {
    return this.files[idx]?.data.length ?? 0;
  }
  remove(idx: number): void {
    const f = this.files[idx];
    if (f) {
      this.used -= f.data.length;
      this.files[idx] = null;
    }
  }
  readbyte(idx: number, offset: number): number {
    return this.files[idx]?.data[offset] ?? -1;
  }
  write(idx: number, data: Uint8Array, force = false): boolean {
    const f = this.files[idx];
    if (!f) throw new Error('File must exist');
    if (!force && this.used + data.length > MAX_FS) return false;
    const next = new Uint8Array(f.data.length + data.length);
    next.set(f.data);
    next.set(data, f.data.length);
    f.data = next;
    this.used += data.length;
    return true;
  }
}

/** The robot world on the virtual clock, keeping each robot call with its step. */
class WorldClock implements Clocked {
  readonly sim: Sim;
  readonly calls: CallRecord[] = [];
  /** The step the course ended at (finished or failed), if it did. */
  finishedAtMs: number | null = null;

  constructor(world: World, oneMotor: boolean) {
    this.sim = new Sim(world, { oneMotor });
  }

  advanceTo(ms: number) {
    while (!this.sim.finished && this.sim.timeMs + 20 <= ms) this.sim.step();
    if (this.sim.finished && this.finishedAtMs === null) this.finishedAtMs = this.sim.timeMs;
    const sensors: Record<string, number> = {};
    for (const name of SENSOR_NAMES) {
      const [kind, side] = name.split('_') as ['line' | 'whisker', 'left' | 'right'];
      sensors[name] = (kind === 'line' ? this.sim.line(side) : this.sim.whisker(side)) ? 1 : 0;
    }
    return { sensors, light: this.sim.lightLevel(), shake: this.sim.wasShaken() };
  }

  call(name: string, value: number): void {
    if (!ROBOT_CALLS.has(name)) return;
    const c = { call: name as CallRecord['call'], value };
    applyCall(this.sim, c);
    if (this.calls.length < MAX_RECORDED_CALLS) {
      this.calls.push({ step: this.sim.timeMs / 20, ...c });
    }
  }
}

/**
 * Reruns a program. A course that ends by itself ends the rerun there; a run the learner stopped
 * ends at `endMs`. Returns the robot calls, or why there was no rerun.
 */
export async function rerunProgram(fw: Firmware, o: RerunOptions): Promise<RerunResult> {
  const clock = new WorldClock(o.world, o.oneMotor);
  const endMs = Math.min(o.endMs ?? o.world.timeLimitMs ?? MAX_RUN_MS, MAX_RUN_MS);
  const maxMoves = o.maxClockMoves ?? DEFAULT_MAX_CLOCK_MOVES;
  let moves = 0;
  const board = new HeadlessBoard(clock, {
    seed: o.seed,
    endMs,
    busyStepMs: o.busyStepMs ?? DEFAULT_BUSY_STEP_MS,
    ...(o.inputs ? { inputs: o.inputs } : {}),
    // The course ended by itself: the run is over (the editor stops recording then too).
    overLimit: () => ++moves > maxMoves
  });
  // A finished course ends the run at the step it finished.
  const advance = clock.advanceTo.bind(clock);
  clock.advanceTo = (ms: number) => {
    const p = advance(ms);
    if (clock.finishedAtMs !== null) throw new RunOver('end');
    return p;
  };

  let over: RunOver | null = null;
  try {
    const mod = await fw.createModule({
      board,
      fs: new Flash(o.files),
      conversions,
      noInitialRun: true,
      print: () => undefined,
      printErr: () => undefined,
      instantiateWasm: (
        imports: WebAssembly.Imports,
        done: (instance: WebAssembly.Instance) => void
      ) => {
        void WebAssembly.instantiate(fw.wasm, imports).then((instance) => done(instance));
        return {};
      }
    });
    board.gestureCallback = (g) => mod._microbit_hal_gesture_callback(g);
    const main = mod.cwrap('mp_js_main', null, ['number'], { async: true });
    await main(64 * 1024);
  } catch (e) {
    over = findRunOver(e);
    if (!over) {
      return { outcome: 'not_rerun', why: 'error', detail: String(e).slice(0, 200) };
    }
  }
  if (over?.why === 'limit' || over?.why === 'panic' || over?.why === 'reset') {
    return { outcome: 'not_rerun', why: over.why };
  }
  return { outcome: 'ran', calls: clock.calls, endMs: clock.finishedAtMs ?? board.timeMs };
}

/** Emscripten may wrap what the clock threw; find our signal in it. */
function findRunOver(e: unknown): RunOver | null {
  for (let x: unknown = e, i = 0; x && i < 4; i++) {
    if (x instanceof RunOver) return x;
    x = (x as { cause?: unknown }).cause;
  }
  return null;
}
