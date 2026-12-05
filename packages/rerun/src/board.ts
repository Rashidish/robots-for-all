// A micro:bit with no screen, sound or radio, for rerunning a program on a server or in a Web
// Worker (competitions CP-5a, CPT-2b). It answers what the simulator firmware asks (jshal.js),
// keeps time on a virtual clock that moves only when the program waits, and lets the robot world
// move on in step with that clock. The learner's presses and slider moves (inputs.ts) are played
// back at the times they happened. Everything a robot run doesn't use is a quiet stand-in.
import { GESTURE_CODES, type RunInput } from './inputs';

/** The same generator the on-screen micro:bit uses (patches/simulator/0006), so a seed gives the
 * same random numbers on the phone and here. */
export function randomWords(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Thrown from the clock to end a rerun: the run reached its end, or a limit. */
export class RunOver extends Error {
  readonly why: 'end' | 'limit' | 'panic' | 'reset';
  constructor(why: RunOver['why']) {
    super(`run over: ${why}`);
    this.why = why;
  }
}

const value = <T>(v: T) => ({ value: v });

/** What the world does when the clock moves on: steps, and the sensor answers for the micro:bit. */
export interface Clocked {
  /** Moves the world to `ms` (virtual), returning what the micro:bit should now read. */
  advanceTo(ms: number): { sensors: Record<string, number>; light: number; shake: boolean };
  /** A robot call from the program, at the current virtual time. */
  call(name: string, value: number, ms: number): void;
}

export interface BoardOptions {
  seed: number;
  /** The run ends at this virtual time (the learner pressed Stop, or the course's limit). */
  endMs: number;
  /** Virtual time a program's busy loop costs per 256 bytecodes (the browser's yield). */
  busyStepMs: number;
  /** A check made as the clock moves: true to stop the run (the host's own time limit). */
  overLimit?: () => boolean;
  /** What the learner did, in time order, played back as the clock passes each time. */
  inputs?: readonly RunInput[];
}

/** A gesture lasts 600 ms, as the editor's gesture buttons do. */
const GESTURE_MS = 600;
const SHAKE = GESTURE_CODES['shake'] ?? 11;
const NO_GESTURE = 0;
/** Where each touch pin sits in the firmware's pin list. */
const PIN_INDEX: Record<string, number> = { pin0: 0, pin1: 1, pin2: 2, pinLogo: 19 };

/** A button or touch pin: down or up, and how many presses since the program last asked. */
class Pressable {
  down = false;
  presses = 0;
  set(down: boolean): void {
    if (down && !this.down) this.presses++;
    this.down = down;
  }
  getAndClearPresses = (): number => {
    const n = this.presses;
    this.presses = 0;
    return n;
  };
  isPressed = (): boolean => this.down;
}

export class HeadlessBoard {
  private nowMs = 0;
  private gestureUntil = -1;
  private nextInput = 0;
  readonly randomWord: () => number;
  /** Set once the module exists, to tell it about gestures. */
  gestureCallback: ((g: number) => void) | undefined;
  robotSensors: Record<string, number> = {};

  readonly display = {
    lightLevel: value(127),
    getPixel: () => 0,
    setPixel: () => undefined,
    clear: () => undefined
  };
  readonly accelerometer = {
    state: {
      accelerometerX: value(0),
      accelerometerY: value(0),
      accelerometerZ: value(-1024),
      gesture: value('none')
    },
    setRange: () => undefined
  };
  readonly compass = {
    state: {
      compassX: value(0),
      compassY: value(0),
      compassZ: value(0),
      compassHeading: value(0)
    },
    getFieldStrength: () => 0
  };
  readonly temperature = value(21);
  readonly buttons = [new Pressable(), new Pressable()];
  private readonly touched = Array.from({ length: 21 }, () => new Pressable());
  readonly pins = this.touched.map((p) => ({
    isTouched: () => p.down,
    getAnalogPeriodUs: () => 20000,
    setAnalogPeriodUs: () => 0
  }));
  readonly microphone = {
    soundLevel: value(0),
    microphoneOn: () => undefined,
    setThreshold: () => undefined
  };
  readonly audio = {
    setVolume: () => undefined,
    setPeriodUs: () => undefined,
    setAmplitudeU10: () => undefined,
    playSoundExpression: () => undefined,
    stopSoundExpression: () => undefined,
    isSoundExpressionActive: () => false,
    default: { init: () => undefined, createBuffer: () => null, writeData: () => undefined },
    speech: { init: () => undefined, createBuffer: () => null, writeData: () => undefined }
  };
  readonly radio = {
    enable: () => undefined,
    disable: () => undefined,
    updateConfig: () => undefined,
    send: () => undefined,
    peek: () => undefined,
    pop: () => undefined
  };
  readonly dataLogging = {
    delete: () => undefined,
    setMirroring: () => undefined,
    setTimestamp: () => undefined,
    beginRow: () => 0,
    endRow: () => 0,
    logData: () => 0
  };
  readonly notifications = {
    onPinOutput: () => undefined,
    onNeopixel: () => undefined,
    onRobotCall: (name: string, v: number) => this.world.call(name, v, this.nowMs),
    onRandomSeed: () => undefined
  };

  private readonly world: Clocked;
  private readonly options: BoardOptions;

  constructor(world: Clocked, options: BoardOptions) {
    this.world = world;
    this.options = options;
    this.randomWord = randomWords(options.seed);
    this.applyWorld(world.advanceTo(0));
    this.applyInputs();
  }

  get timeMs(): number {
    return this.nowMs;
  }

  // --- The clock ----------------------------------------------------------------------------

  initialize(): void {
    // The phone starts its clock when the program starts; so does this one (at 0).
  }

  ticksMilliseconds(): number {
    return Math.floor(this.nowMs);
  }

  /** The firmware waits: `ms` 5 when idle (sleep), 0 every 256 bytecodes (busy). Never waits. */
  idle(ms: number): number {
    this.moveTo(this.nowMs + (ms > 0 ? ms : this.options.busyStepMs));
    return 1;
  }

  private moveTo(ms: number): void {
    if (this.options.overLimit?.()) throw new RunOver('limit');
    const to = Math.min(ms, this.options.endMs);
    this.nowMs = to;
    this.applyWorld(this.world.advanceTo(to));
    this.applyInputs();
    if (this.gestureUntil >= 0 && to >= this.gestureUntil) {
      this.gestureUntil = -1;
      this.setGesture('none', NO_GESTURE);
    }
    if (to >= this.options.endMs) throw new RunOver('end');
  }

  private applyWorld(p: ReturnType<Clocked['advanceTo']>): void {
    this.robotSensors = { ...p.sensors };
    // The editor tells the micro:bit the world's light at least 10 times a second, so in the
    // Robot view the world's light wins over the learner's slider.
    this.display.lightLevel.value = p.light;
    if (p.shake) {
      this.gestureUntil = this.nowMs + GESTURE_MS;
      this.setGesture('shake', SHAKE);
    }
  }

  /** Plays back every input whose time has come, in order, as the editor's controls did. */
  private applyInputs(): void {
    const inputs = this.options.inputs ?? [];
    while (this.nextInput < inputs.length) {
      const input = inputs[this.nextInput];
      if (!input || input[0] > this.nowMs) break;
      this.nextInput++;
      this.applyInput(input[1], input[2]);
    }
  }

  private applyInput(id: string, v: number | string): void {
    if (id === 'buttonA' || id === 'buttonB') {
      this.buttons[id === 'buttonA' ? 0 : 1]?.set(v === 1);
    } else if (id in PIN_INDEX) {
      this.touched[PIN_INDEX[id] ?? 0]?.set(v === 1);
    } else if (id === 'gesture') {
      // The editor's gesture buttons hold a gesture for 600 ms, as a shake from the world does.
      this.gestureUntil = v === 'none' ? -1 : this.nowMs + GESTURE_MS;
      this.setGesture(String(v), GESTURE_CODES[String(v)] ?? NO_GESTURE);
    } else if (typeof v === 'number') {
      if (id === 'lightLevel') this.display.lightLevel.value = v;
      else if (id === 'temperature') this.temperature.value = v;
      else if (id === 'soundLevel') this.microphone.soundLevel.value = v;
      else if (id === 'compassHeading') this.compass.state.compassHeading.value = v;
      else if (id === 'accelerometerX') this.accelerometer.state.accelerometerX.value = v;
      else if (id === 'accelerometerY') this.accelerometer.state.accelerometerY.value = v;
      else if (id === 'accelerometerZ') this.accelerometer.state.accelerometerZ.value = v;
    }
  }

  private setGesture(name: string, code: number): void {
    this.accelerometer.state.gesture.value = name;
    this.gestureCallback?.(code);
  }

  // --- Serial, reset and panic ----------------------------------------------------------------

  readSerialInput(): number {
    return -1;
  }
  writeSerialOutput(): void {}
  isSerialOutputBusy(): boolean {
    return false;
  }
  throwReset(): never {
    throw new RunOver('reset');
  }
  throwPanic(): never {
    throw new RunOver('panic');
  }
  stopComponents(): void {}
  writeRadioRxBuffer(): number {
    return 0;
  }
}

/** What jshal.js asks of `Module.conversions` (only gestures matter here). */
export const conversions = {
  convertAccelerometerStringToNumber: (v: string): number => (v === 'shake' ? SHAKE : NO_GESTURE),
  convertAudioBuffer: () => undefined,
  convertSoundThresholdNumberToString: (n: number): 'low' | 'high' => (n === 1 ? 'high' : 'low')
};
