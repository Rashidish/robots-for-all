// The `machine` shim (ADR-0030 point 3, electronics lab EL-35): a Pico or ESP32 program runs in the
// on-screen micro:bit. The micro:bit's MicroPython has its own built-in `machine` module, which a file
// can't replace, so the program's `import machine` and `from machine import` lines are pointed at
// `rfa_machine.py`, added to its files. That file maps machine.Pin, PWM and ADC onto pin0, pin1 and
// pin2 through the profile's `sim` pins. What the shim can't stand in for (Wi-Fi, Bluetooth, a second
// core, the boards' own modules) is refused before running, in plain words, never faked.
import type { ControllerProfile } from './controllers';

/** Modules a board has that the on-screen micro:bit can't stand in for; each is a reason to refuse. */
export const NOT_ON_SCREEN: Record<string, string> = {
  network: 'wifi',
  espnow: 'wifi',
  urequests: 'wifi',
  requests: 'wifi',
  socket: 'wifi',
  bluetooth: 'bluetooth',
  ubluetooth: 'bluetooth',
  _thread: 'second_core',
  rp2: 'board_module',
  esp32: 'board_module',
  esp: 'board_module'
};

export type Refusal =
  | { reason: 'wifi' | 'bluetooth' | 'second_core' | 'board_module'; module: string }
  | { reason: 'pin'; pin: string }
  | { reason: 'no_sim' };

const IMPORT = /^(\s*)(?:import\s+([\w.]+)(?:\s+as\s+\w+)?|from\s+([\w.]+)\s+import\b)/gm;

/** Why this program can't run on screen for this board, or null when it can. */
export function refusal(profile: ControllerProfile, code: string): Refusal | null {
  if (!profile.sim) return { reason: 'no_sim' };
  for (const m of code.matchAll(IMPORT)) {
    const mod = (m[2] ?? m[3] ?? '').split('.')[0] ?? '';
    const why = NOT_ON_SCREEN[mod];
    if (why) return { reason: why as 'wifi', module: mod };
  }
  const onScreen = new Set(Object.keys(pinMap(profile)).map(Number));
  // Pin(25), PWM(Pin(15)), ADC(26): a literal pin number the screen has no pin for.
  for (const m of code.matchAll(/\b(?:Pin|ADC)\(\s*(?:(\d+)|["']([^"']*)["'])/g)) {
    if (m[2] !== undefined) return { reason: 'pin', pin: m[2] };
    if (!onScreen.has(Number(m[1]))) return { reason: 'pin', pin: String(m[1]) };
  }
  return null;
}

/** The board's MicroPython pin numbers that the on-screen micro:bit has, to its pin numbers 0–2. */
export function pinMap(profile: ControllerProfile): Record<number, number> {
  const out: Record<number, number> = {};
  if (!profile.sim) return out;
  (['P0', 'P1', 'P2'] as const).forEach((sim, i) => {
    const pin = profile.pins.find((p) => p.name === profile.sim?.pins[sim]);
    if (pin) out[pin.number] = i;
  });
  return out;
}

/** The program pointed at the shim: `import machine` reads `import rfa_machine as machine`. */
export function rewrite(code: string): string {
  return code
    .replace(/^(\s*)import\s+machine\s+as\s+(\w+)/gm, '$1import rfa_machine as $2')
    .replace(/^(\s*)import\s+machine\b(?!\w)/gm, '$1import rfa_machine as machine')
    .replace(/^(\s*)from\s+machine\s+import\b/gm, '$1from rfa_machine import');
}

/** The shim file for this board. Pin numbers it has no pin for raise ValueError (refusal() stops literal ones first). */
export function shimFile(profile: ControllerProfile): string {
  const map = pinMap(profile);
  const entries = Object.entries(map)
    .map(([n, i]) => `${n}: pin${i}`)
    .join(', ');
  return `# Robots For All: machine on the on-screen micro:bit (ADR-0030)
from microbit import pin0, pin1, pin2
import microbit
_PINS = {${entries}}

def _pin(p):
    n = p._n if isinstance(p, Pin) else p
    if n not in _PINS:
        raise ValueError(n)
    return _PINS[n]

class Pin:
    IN = 0
    OUT = 1
    PULL_UP = 1
    PULL_DOWN = 2
    def __init__(self, n, mode=-1, pull=None, value=None):
        self._n = n
        self._p = _pin(n)
        if pull == Pin.PULL_UP:
            self._p.set_pull(self._p.PULL_UP)
        elif pull == Pin.PULL_DOWN:
            self._p.set_pull(self._p.PULL_DOWN)
        if value is not None:
            self.value(value)
    def init(self, mode=-1, pull=None, value=None):
        self.__init__(self._n, mode, pull, value)
    def value(self, v=None):
        if v is None:
            return self._p.read_digital()
        self._p.write_digital(1 if v else 0)
    def __call__(self, v=None):
        return self.value(v)
    def on(self):
        self.value(1)
    def off(self):
        self.value(0)
    def high(self):
        self.value(1)
    def low(self):
        self.value(0)
    def toggle(self):
        self.value(0 if self._p.read_digital() else 1)

class PWM:
    def __init__(self, pin, freq=None, duty_u16=None, duty=None):
        self._p = _pin(pin)
        if freq:
            self.freq(freq)
        if duty_u16 is not None:
            self.duty_u16(duty_u16)
        if duty is not None:
            self.duty(duty)
    def freq(self, f=None):
        if f is None:
            return self._f
        self._f = f
        self._p.set_analog_period_microseconds(max(256, int(1000000 / f)))
    def duty_u16(self, d=None):
        if d is None:
            return self._d
        self._d = d
        self._p.write_analog(min(1023, d >> 6))
    def duty(self, d=None):
        if d is None:
            return self._d >> 6
        self.duty_u16(d << 6)
    def deinit(self):
        self._p.write_digital(0)

class ADC:
    ATTN_11DB = 3
    WIDTH_12BIT = 3
    def __init__(self, pin, atten=None):
        self._p = _pin(pin)
    def atten(self, a):
        pass
    def width(self, w):
        pass
    def read_u16(self):
        return self._p.read_analog() << 6
    def read(self):
        return self._p.read_analog() << 2

def reset():
    microbit.reset()

def freq(f=None):
    return 64000000
`;
}

/** The program's files with the shim: main.py rewritten and rfa_machine.py added. */
export function withShim(
  profile: ControllerProfile,
  files: Record<string, string>
): Record<string, string> {
  if (profile.flash.route === 'hex-webusb') return files;
  return {
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        name,
        name.endsWith('.py') ? rewrite(text) : text
      ])
    ),
    'rfa_machine.py': shimFile(profile)
  };
}
