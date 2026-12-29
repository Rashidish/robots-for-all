// The rfa_robot MicroPython module (ADR-0008): the same robot calls on every board, with only
// this board's details inside. It is added next to main.py, like game.py, when a program uses it.
//
//   import rfa_robot
//   rfa_robot.motor("left", 60)      # −100 (full backward) … 100 (full forward)
//   rfa_robot.stop()
//   rfa_robot.pen(True)              # pen down; False lifts it
//   rfa_robot.line("left")           # True over a dark line
//   rfa_robot.whisker("right")       # True while pressed
import { DEFAULT_CONTROLLER, type PinMotor, type Profile, sensorPins } from './profile';

/** Most bytes the module may use on the micro:bit, profile data included (ADR-0008). */
export const MODULE_BUDGET_BYTES = 4096;

/** Pen servo duty (0–1023 at a 20 ms period): 0° = pen down, 90° = pen up (M4 spec FR-13). */
export const PEN_DOWN_DUTY = 26;
export const PEN_UP_DUTY = 77;

/** "Test my robot" fixes, kept in the learner's settings on the device (ADR-0008 risks). */
export interface Fixes {
  flipLeft?: boolean;
  flipRight?: boolean;
  swapMotors?: boolean;
  flipLineSensors?: boolean;
}

/** The rfa_robot.py source for this board, with the learner's fixes applied. */
export function rfaRobotPy(profile: Profile, fixes: Fixes = {}): string {
  if (profile.motors.method !== 'pins') {
    throw new Error(`rfa_robot: no driver yet for ${profile.motors.method} boards (${profile.id})`);
  }
  const flip = (m: PinMotor, yes: boolean | undefined): PinMotor =>
    yes ? { forward: m.backward, backward: m.forward } : m;
  const own = profile.motors.right;
  const [first, second] =
    fixes.swapMotors && own ? [own, profile.motors.left] : [profile.motors.left, own];
  const left = flip(first, fixes.flipLeft);
  const right = second ? flip(second, fixes.flipRight) : undefined;

  if (profile.controller !== DEFAULT_CONTROLLER) return machineRobotPy(profile, left, right);

  const sensors = sensorPins(profile);
  const used = new Set<number>();
  const pin = (n: number) => {
    used.add(n);
    return `pin${n}`;
  };
  const motorEntries = (
    [
      ['left', left],
      ['right', right]
    ] as const
  ).flatMap(([side, m]) => (m ? [`"${side}": (${pin(m.forward)}, ${pin(m.backward)})`] : []));
  const pair = (l: number | undefined, r: number | undefined) =>
    [l === undefined ? '' : `"left": ${pin(l)}`, r === undefined ? '' : `"right": ${pin(r)}`]
      .filter(Boolean)
      .join(', ');
  const lineEntries = pair(sensors.lineLeft, sensors.lineRight);
  const whiskerEntries = pair(sensors.whiskerLeft, sensors.whiskerRight);
  const penPin = sensors.pen === undefined ? 'None' : pin(sensors.pen);
  const dark = fixes.flipLineSensors ? 1 - profile.lineDark : profile.lineDark;
  const imports = [...used].sort((a, b) => a - b).map((n) => `pin${n}`);

  return `# rfa_robot.py - Robots For All robot calls (ADR-0008). Board: ${profile.id} v${profile.version}.
# Made by the code editor for this board: programs call these, never pins.
from microbit import ${imports.join(', ')}

_MOTORS = {${motorEntries.join(', ')}}
_LINE = {${lineEntries}}
_WHISKER = {${whiskerEntries}}
_PEN = ${penPin}
_DARK = ${dark}

for _p in _WHISKER.values():
    _p.set_pull(_p.PULL_DOWN)


def motor(side, speed):
    pins = _MOTORS.get(side)
    if pins is None:
        return
    speed = max(-100, min(100, int(speed)))
    on, off = pins if speed >= 0 else (pins[1], pins[0])
    off.write_digital(0)
    if speed == 0:
        on.write_digital(0)
    else:
        on.write_analog(abs(speed) * 1023 // 100)


def stop():
    for side in _MOTORS:
        motor(side, 0)


def line(side):
    p = _LINE.get(side)
    return p is not None and p.read_digital() == _DARK


def whisker(side):
    p = _WHISKER.get(side)
    return p is not None and p.read_digital() == 1


def pen(down):
    if _PEN is not None:
        _PEN.set_analog_period(20)
        _PEN.write_analog(${PEN_DOWN_DUTY} if down else ${PEN_UP_DUTY})


def say(phrase):
    # The robot's phrases are heard on the on-screen robot; the real robot has no voice yet.
    pass
`;
}

/** Motor PWM on a Pico or ESP32: 1 kHz, the speed as a 16-bit duty (MicroPython's `duty_u16`). */
export const MACHINE_MOTOR_HZ = 1000;
/** The pen servo's duties at 50 Hz as 16-bit values: the micro:bit's 0–1023 duties times 64. */
export const MACHINE_PEN_DOWN_U16 = PEN_DOWN_DUTY * 64;
export const MACHINE_PEN_UP_U16 = PEN_UP_DUTY * 64;

/**
 * rfa_robot.py for a Pico or ESP32 robot (NG-g2b4b, ADR-0030 point 2): the same calls, driven through
 * MicroPython's `machine` with the board's GPIO numbers from its robot profile.
 */
function machineRobotPy(profile: Profile, left: PinMotor, right: PinMotor | undefined): string {
  const sensors = sensorPins(profile);
  const motors = (
    [
      ['left', left],
      ['right', right]
    ] as const
  ).flatMap(([side, m]) => (m ? [`"${side}": (_out(${m.forward}), _out(${m.backward}))`] : []));
  const pair = (l: number | undefined, r: number | undefined, pull: string) =>
    [
      l === undefined ? '' : `"left": Pin(${l}, Pin.IN${pull})`,
      r === undefined ? '' : `"right": Pin(${r}, Pin.IN${pull})`
    ]
      .filter(Boolean)
      .join(', ');
  return `# rfa_robot.py - Robots For All robot calls (ADR-0008). Board: ${profile.id} v${profile.version} (${profile.controller}).
# Made by the code editor for this board: programs call these, never pins.
from machine import Pin, PWM


def _out(n):
    p = PWM(Pin(n))
    p.freq(${MACHINE_MOTOR_HZ})
    p.duty_u16(0)
    return p


_MOTORS = {${motors.join(', ')}}
_LINE = {${pair(sensors.lineLeft, sensors.lineRight, '')}}
_WHISKER = {${pair(sensors.whiskerLeft, sensors.whiskerRight, ', Pin.PULL_DOWN')}}
_PEN_PIN = ${sensors.pen === undefined ? 'None' : sensors.pen}
_DARK = ${profile.lineDark}
_pen = None


def motor(side, speed):
    pins = _MOTORS.get(side)
    if pins is None:
        return
    speed = max(-100, min(100, int(speed)))
    on, off = pins if speed >= 0 else (pins[1], pins[0])
    off.duty_u16(0)
    on.duty_u16(abs(speed) * 65535 // 100)


def stop():
    for side in _MOTORS:
        motor(side, 0)


def line(side):
    p = _LINE.get(side)
    return p is not None and p.value() == _DARK


def whisker(side):
    p = _WHISKER.get(side)
    return p is not None and p.value() == 1


def pen(down):
    global _pen
    if _PEN_PIN is None:
        return
    if _pen is None:
        _pen = PWM(Pin(_PEN_PIN))
        _pen.freq(50)
    _pen.duty_u16(${MACHINE_PEN_DOWN_U16} if down else ${MACHINE_PEN_UP_U16})


def say(phrase):
    # The robot's phrases are heard on the on-screen robot; the real robot has no voice yet.
    pass
`;
}

/**
 * The micro:bit names a Robots For All program may use on a Pico or ESP32 (NG-g2b4b): `sleep` and
 * `running_time`, so a level's `from microbit import *` needs no change. Anything else from the
 * micro:bit (its display, buttons, sensors) isn't on these boards; the editor refuses it, in words.
 */
export const BOARD_MICROBIT_NAMES = ['sleep', 'running_time'] as const;

/** microbit.py for a Pico or ESP32: only BOARD_MICROBIT_NAMES, on MicroPython's `time`. */
export const BOARD_MICROBIT_PY = `# microbit.py - Robots For All: the micro:bit's sleep and running_time on this board (NG-g2b4b).
# Only these two; the micro:bit's display, buttons and sensors aren't on this board.
import time


def sleep(ms):
    time.sleep_ms(int(ms))


def running_time():
    return time.ticks_ms()
`;
