# ADR-0030: Controller profiles

- **Status:** Accepted (owner, 2026-12-15; ESP32 firmware both ways, point 4)
- **Date:** 2026-12-15
- **Decider:** Rashid Ishmail (owner); drafted by Claude Code

## Context
The lab, the simulator, the code editor and flashing all assume one controller today: the BBC
micro:bit V2. MicroPython runs on it from a `.hex` built in the browser and sent over WebUSB (ADR-0005).
The on-screen micro:bit is the micro:bit Foundation's simulator (ADR-0006). Robot programs never name
pins; they call the robot through a robot profile (ADR-0008, `content/robots/<id>.json`).

The spec (EL-33 to EL-35) asks for cheaper controllers: the **Raspberry Pi Pico** and **ESP32** boards,
both running MicroPython. It also asks for **extension boards** (motor and servo boards) as lab parts, and
for lessons and programs that carry over between controllers. Adding a controller should take a profile
and a review, not new code.

What has to hold (CLAUDE.md): everything from our own domain, no heavy dependencies, works offline
after the first load, works on cheap Android phones, batteries only, up to 6 V.

## Options considered
| Option | Notes |
|---|---|
| A. Code per controller in the lab, editor and flashing | Rejected: every new board is a code change, and the three places drift apart |
| B. A simulator per controller (for example a Pico emulator in WebAssembly) | Rejected for now: a second multi-megabyte engine per board, and none we could check as well as the micro:bit one |
| C. **A controller profile (JSON, checked) read by the lab, editor and flashing; the micro:bit simulator runs every controller's program through a small `machine` shim; two flashing routes** | Chosen |

## Decision
1. **Profiles** live in `content/controllers/<id>.json`, checked at build time with Zod like worlds and
   circuits, reviewed and withdrawn like them:
   - `id`, `name` (a word key), `part` (the parts catalogue id, which gives the price and where to buy),
     `logic_volts` (3.3) and `max_supply_volts`;
   - `pins`: each pin's name as printed on the board, its MicroPython number, and its abilities
     (`digital_in`, `digital_out`, `pwm`, `analog_in`, `i2c`, `touch`), plus pins to avoid (for example
     ESP32 strapping pins) with the reason;
   - `flash`: `"hex-webusb"` (micro:bit) or `"raw-repl-serial"` (Pico, ESP32), and the MicroPython
     firmware it expects (version and SHA-256, served from our domain);
   - `sim`: how the on-screen micro:bit stands in for the board (point 3), or `null` if programs for
     this controller can't run on screen yet.
   `micro:bit V2` is written as the first profile, and the existing code reads it, so nothing changes
   for learners.
2. **Programs stay portable** (EL-35): blocks generate robot calls through robot profiles (ADR-0008),
   which gain a `controller` field. A robot profile for a Pico robot names its pins in the Pico's
   numbers; the program doesn't change. A lesson lists the controllers it supports (`controllers:` in
   the front matter, default `[microbit-v2]`); the editor offers only those.
3. **On screen**, a Pico or ESP32 program runs in the micro:bit simulator with a small `machine.py` shim
   added to its files. The shim maps `machine.Pin(n)`, `machine.PWM` and `machine.ADC` to the micro:bit's
   pins through the profile's `sim` pin map, so P0, P1 and P2 in the lab stand for the profile's first
   three pins. The board picture changes; the engine doesn't. What the shim can't stand in for (Wi-Fi,
   Bluetooth on the ESP32, the Pico's second core) is refused before running, in plain words, never
   faked.
4. **Flashing:**
   - **micro:bit**: as today (ADR-0005).
   - **Pico and ESP32**: the program files are copied over the serial port with MicroPython's raw REPL
     (paste mode), the way desktop tools do it, written in a few hundred lines of our own TypeScript.
     The serial port is **Web Serial**. Where a browser has no Web Serial (to be checked for Chrome on Android), we
     use **web-serial-polyfill** (Google, Apache-2.0, small), which speaks USB CDC over WebUSB.
     Whether the polyfill works with the boards' USB chips (the Pico's native USB, the CH340 and CP2102
     on cheap ESP32 boards) is checked on real phones before EL-33 is ticked (test plan).
   - **Firmware**: the board needs MicroPython once. The Pico takes a UF2 file dragged onto the drive
     it shows when BOOTSEL is held, so we serve the `.uf2` and show the steps. For the ESP32 (owner, 2026-12-15) the
     learner or teacher chooses one of two ways: **set it up from a computer** (we serve the firmware and
     show the steps, a one-time job) or **from this phone** with **esptool-js** (Apache-2.0, about 870 KB
     unpacked), served from our domain and loaded only when that way is chosen, never with the lab or the
     editor. The profile lists the ways a board offers in `flash.setup` (`uf2-drive`, `computer`,
     `phone`).
5. **Extension boards** (EL-34) are lab parts (`packages/circuit`) with a pin map onto a named controller,
   built-in motor drivers and a battery input. The lab knows which controller pins they take. Which
   boards appear follows the owner's board decision.
6. **Classes** (ADR-0029): profiles and the shim are public; nothing here is private.

## Consequences
- A new controller is a JSON file, a catalogue part, a picture and a review, plus a real-board check.
- One simulator stays. On-screen runs of Pico and ESP32 programs are an approximation through the shim;
  the lab says so beside the board picture.
- The serial route adds a small amount of code and one small dependency (web-serial-polyfill), loaded
  only when a Pico or ESP32 is flashed.
- Lessons, robot profiles and the editor gain a controller field; their checks grow with it.
- esptool-js is the one large dependency, and only someone setting up an ESP32 from a phone downloads
  it, once.
- Still to check on real phones (test plan): the polyfill with each board's USB chip, and esptool-js
  on Chrome for Android.
