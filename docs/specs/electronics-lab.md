# Spec: Digital electronics lab (build and test circuits on screen)

> **Version:** 0.15 · **Date:** 2026-12-08 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-02: build everything that needed a spec; defaults as recommended)
> Depends on: the Electronics library (topics, families, maps; `docs/specs/electronics.md`), the parts catalogue (`docs/specs/robot-parts-next.md`), the on-screen micro:bit (ADR-0006) and simulator (ADR-0007, ADR-0008), lessons format, CLAUDE.md §2 and §8 (battery-only, low voltage).

---

## 1. Purpose

Before buying parts or wiring a real robot, learners need to try circuits safely: light an LED, see why it needs a resistor, add a switch, a buzzer, a motor, a sensor, and connect them to a micro:bit. The lab lets them **build circuits on screen on a breadboard, test them, and break them safely**, then print the wiring to build it for real.

## 2. Recommended defaults (owner can change)

1. **Our own small circuit engine, no heavy library.** Open-source circuit simulators are either large or GPL-licensed (which doesn't fit our permissive-licence rule); the circuits we need are small, low-voltage DC circuits, so a small solver (modified nodal analysis, a few hundred lines) is enough. It runs on the phone, offline.
2. **Only safe, low-voltage parts:** batteries 1.5–6 V (AA/AAA packs, no coin cells, no mains, no lithium packs), resistors, LEDs (several colours), switches and push buttons, a buzzer, a small DC motor, a light sensor (LDR), a potentiometer, the micro:bit edge connector pins (3 V), a motor driver board as one block, wires. The parts match the catalogue and Electronics topics.
3. **Two views of the same circuit:** a **breadboard** view (like the real thing) and a **circuit diagram** view (CAPS symbols). Switching shows how one becomes the other.
4. **Safe failure, made visible:** too much current makes the LED "burn out" with a puff picture and an explanation; a short circuit makes the battery "get hot" with a warning; nothing scary, everything explained and undone with one tap.
5. **micro:bit in the lab:** the on-screen micro:bit can sit on the breadboard; its pins drive the circuit and read sensors, running the learner's block or Python program.
6. **Picture-first, no measuring jargon at first:** brightness, buzzing and spinning show what's happening; older learners turn on a meter (volts and milliamps at any point) and Ohm's law notes.

## 3. User journey

A Grade 5 learner opens the lesson *Make an LED light up*. The lab opens with a battery pack, an LED and wires on a breadboard. They connect them; the LED glows too brightly and burns out ("Too much current. Add a resistor."). They undo, add a 220 Ω resistor, and it glows safely. They flip to the circuit diagram view and see the same circuit as symbols. Next they add a push button, then put the on-screen micro:bit on the breadboard and blink the LED from a block program. At the end they tap **Print wiring** and build it with real parts from the "You will need" list.

## 4. Requirements

| ID | Requirement |
|---|---|
| EL-1 | Lab page `/electronics/lab/` and an embedded lab inside lessons and Electronics topics (`lab: <circuit id>` in front matter opens a starting circuit). |
| EL-2 | Breadboard view: tap a part in the tray to place it; tap a hole, then another, to add a wire (no precise dragging needed on small screens); move, rotate and delete; undo and redo; zoom and pan; works at 360 px with touch and keyboard. |
| EL-3 | Circuit diagram view generated from the same circuit (CAPS symbols); learners can also build in the diagram view. |
| EL-4 | Solver: DC analysis of the circuit every time it changes (under 50 ms on a low-end phone for 30 parts); LEDs as diodes with a forward voltage and maximum current; motors and buzzers as loads with a minimum voltage to run; LDR and potentiometer change with sliders. |
| EL-5 | Feedback: LED brightness, motor speed, buzzer sound, and safe failures (burnt LED, hot battery on a short, motor too weak), each with a short explanation key (i18n) and one-tap undo. |
| EL-6 | Meter (switch on for Grade 6+ or in lessons that ask): tap two points for volts; tap a wire for milliamps; Ohm's law note. |
| EL-7 | micro:bit on the breadboard: its pins (3 V logic, P0–P2 and more) connect to the circuit; the learner's program (blocks or Python) runs in the on-screen micro:bit and drives or reads the circuit; a motor needs the motor driver block (as on the real robot). |
| EL-8 | Parts only from a safe list (§2.2), each linked to its Electronics topic and catalogue part; voltage sources limited to 6 V by the engine. |
| EL-9 | Save circuits on the phone (with programs), share into submissions (a circuit can be evidence), and **Print wiring**: A4 breadboard picture with numbered wires and a parts list with prices. |
| EL-10 | Challenges: a lesson can set a goal checked by the solver ("the LED is lit and the current is under 20 mA", "the buzzer sounds only when the button is pressed"). |
| EL-11 | Content: 10 lab lessons for Grades 4–9 (Electronics families: power, brain, senses, muscles, nerves), linked to CAPS codes, `in_review`. *As built, EL-e2 (2026-12-08):* the five Grades 4–6 lessons; their CAPS links say "to confirm against CAPS" until the reviewer checks them. *As built, EL-e3 (2026-12-08):* the five Grades 7–9 lessons with the micro:bit; each has a starter program, and its challenge is met only with the fix in place and the program running (a pin that drives an LED or motor directly overloads; an input needs its pull-down or a voltage divider). |
| EL-12 | Offline after first load; the lab under 120 KB compressed (engine, part pictures as SVG paths without words, UI). |

## 5. Technical notes

- `packages/circuit`: circuit model (parts, nodes, wires), the solver (modified nodal analysis with a simple diode model and iteration), part definitions (pins, behaviour, limits), and tests against hand-worked examples.
- UI in a Svelte island; SVG rendering; no new dependencies.
- Circuits stored as JSON (`.rfa-circuit.json`), checked before use, same as programs. *As built (EL-a):* the checks are hand-written in `packages/circuit/src/model.ts` (no Zod in the package, so the lab's download stays small): only known parts and pins, batteries of 1.5, 3, 4.5 or 6 V (AA cells), resistors from the E-series list, at most 40 parts and 120 wires.

## 6. Accessibility, safety, cost

- Every part and wire has a text description for screen readers ("Red LED, long leg in row 12"); the circuit diagram view helps learners who find the breadboard hard to see.
- Safety messages mirror real rules: never mains, never coin cells, adult help with batteries that get hot.
- No server cost; no data beyond page loads.

## 7. AI opportunities

- The helper explains why a circuit doesn't work ("the LED is the wrong way round") from the circuit JSON (no personal data).
- Back office: draft lab lessons and starting circuits (reviewed).

## 8. Revenue

- "Get these parts" links to the kit store (switch) when every part is in a kit.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Solver gives wrong results | Unit tests against worked examples; limits to simple DC circuits; people check by a teacher with real parts |
| Fiddly on small screens | Tap-to-place and tap-to-wire, zoom, the diagram view |
| Learners think the screen replaces the real thing | Every lesson ends with Print wiring and a real build |

## 10. Work plan

1. **EL-a:** `packages/circuit` (model, solver, part definitions, tests). *As built (2026-12-08):* nodal analysis with batteries as Norton sources (1.5 V and 0.3 Ω per AA cell); LEDs as a forward voltage by colour plus 15 Ω, burnt above 30 mA; motors (5 Ω, start at 1 V, full at 3 V) and buzzers (150 Ω, sound from 2 V); the LDR (100 kΩ dark to 1 kΩ bright) and potentiometer from a 0–1 level; the micro:bit at 3 V with 50 Ω pins that overload above 10 mA, pins it doesn't set read as inputs; the motor driver's outputs follow IN1 and IN2 from the battery on VM. LED and driver states iterate until they settle. Problems come back as translation keys (`circuit_led_burnt`, `circuit_led_backwards`, `circuit_battery_short`, `circuit_motor_weak`, `circuit_pin_overload`) for EL-b to show. A 30-part circuit solves in well under 10 ms on a laptop. The parts catalogue has no resistor, LED, LDR or buzzer entries yet; the lab's parts link to it once they're added.
2. **EL-b:** lab page and embedded lab: breadboard view, tap-to-wire, feedback and safe failures, undo. *As built, EL-b1 (2026-12-08):* `/electronics/lab/`, linked from the top of the Electronics library. The board stands upright on a phone (rows 1–30 down, holes a–j and the rails across), so it fits 360 px; Bigger and Smaller zoom it. Tap a part in the tray, then a hole: its first leg goes in that hole and its other legs in the rows below (a battery pack plugs into the + and − rails of the tapped row). Wire, then two holes. Choose, then a part: its settings (cells, ohms, colour, switch, button, light, knob), Turn round, Remove. One thing per hole. Undo and redo (50 steps), Start again; each problem shows its explanation with an Undo button. Keyboard users place parts and wires by hole name, and the list "In your circuit" describes every part, where it is and what it's doing. The circuit stays on the phone (`localStorage`). Motors spin with SVG animation (none when motion is reduced); the buzzer shows sound waves but makes no sound yet. The micro:bit and motor driver join the tray with EL-c. *As built, EL-b2 (2026-12-08):* starting circuits live in `content/circuits/<id>.json` (`id`, `status`, `circuit`), checked at build and reviewed like worlds (the live site shows only published ones; their back-office review comes with the lab lessons, EL-e). A lesson or Electronics topic names one with `lab: <id>`; the page shows *Try it in the lab* and a button that opens the lab there (its script loads only then; the circuit is in the page, so it works offline once the page is). Each page keeps its own circuit on the phone, and Start again goes back to the starting circuit. The first one, `led-resistor`, is on the LED topic.
3. **EL-c:** circuit diagram view, meter, micro:bit on the breadboard running programs. *As built, EL-c1 (2026-12-08):* a Breadboard / Circuit diagram switch above the board. The diagram is worked out from the breadboard: one upright line per node (points joined by wires and strips), ordered from the highest voltage on the left to the lowest on the right, so current flows left to right; each part on its own row, drawn from its first leg to its second, with junction dots and values (V, Ω, kΩ). Symbols: cells (one per 1.5 V, long plate +), resistor (rectangle), LED (triangle, bar and arrows, filled when lit, grey when burnt), switch and push button (open or closed), buzzer, motor (M in a circle), LDR (resistor in a circle with arrows in), potentiometer (resistor with the wiper arrow on its own line). Tap a symbol to choose its part. Building on the diagram itself is EL-c4; the micro:bit is EL-c3. *As built, EL-c2 (2026-12-08):* a **Meter** switch beside Undo (off at first; the lab has no grade yet, so anyone can switch it on, and lessons will say when to). With it on, **Measure volts** joins the tray: tap a hole for the red probe and another for the black, and the meter shows the volts between them (or that a hole isn't joined to the circuit). A chosen part shows its current (mA) and the voltage across it, and a resistor adds Ohm's law with its own numbers (V = I × R). Current is read through parts, not wires: wires join points into one node in the solver, so a wire has no current of its own to show. *As built, EL-c3a (2026-12-08):* the micro:bit (on an edge-connector breakout: 3V, GND, P0, P1, P2, one pin per row) and the motor driver (IN1, IN2, VM, GND, OUT1, OUT2) join the tray. With a micro:bit on the board, a **micro:bit program** panel lists the programs saved in the code editor on this phone (blocks or Python; nothing is uploaded) with Run and Stop and a link to the code editor. Run loads the same on-screen micro:bit as the editor (ADR-0006) only then; the pins the program sets drive the circuit (P0–P2 at 3 V through 50 Ω, an analog output counting as on from half way, since the lab has no pulses), and the list says which pins are on. The micro:bit gives 3 V on its 3V pin whether or not a program runs. In the diagram, the micro:bit and the motor driver are blocks joined to the lines of their connected pins, each pin named. Reading the circuit from a program (`read_digital`, `read_analog`) needs a simulator patch: EL-c3b. *As built, EL-c3b (2026-12-08):* simulator patch 0007 (ADR-0006) makes `read_digital` and `read_analog` on P0–P2 return what the embedding page puts on the pin (a `pin_input` message), instead of always 0; the editor sends none, so nothing changes there. While a program runs, the lab sends each pin the program hasn't set: high above 1.5 V, and 0 to 1023 for 0 to 3 V from the micro:bit's GND, again whenever the circuit changes (a button pressed, the light or the knob turned). An open button leaves a pin floating, as on a real board, so lessons use a pull-down resistor. A pin the program has set stays an output until the program stops. *As built, EL-c4 (2026-12-08):* in the diagram view, a part tapped in the tray goes straight onto the breadboard where its legs share a strip with nothing (a battery pack on the top rails, or the bottom ones if the top are in use), so it joins nothing yet and each leg is its own line; the hint says which holes it went into. Wire becomes **Join**: tap a line, then another (the same line again lets go), and a wire goes on the breadboard between a free hole on each node's strips. "No room" when a strip is full. Lines with one part on them get a short length so they can be tapped. Changing a part, turning it round and removing it work by tapping its symbol, as before. The breadboard always holds the circuit, so Undo, the meter and Print wiring (EL-d) work the same from either view.
4. **EL-d:** saving, Print wiring, challenges, submissions evidence.
5. **EL-e:** 10 lab lessons (`in_review`), links from Electronics topics and maps.

## 11. Acceptance criteria

- An LED with no resistor on 4.5 V burns out with the explanation; with 220 Ω it lights; the meter shows about 10–15 mA.
- A short circuit shows the hot-battery warning; undo restores the circuit.
- A block program on the on-screen micro:bit blinks an LED on the breadboard.
- The lab works offline at 360 px and stays under 120 KB.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft with recommended defaults |
| 0.1 | 2026-12-02 | Owner approved with the recommended defaults (status line updated; no other change) |
| 0.2 | 2026-12-08 | EL-a as built: hand-written file checks instead of Zod, the solver's part values |
| 0.3 | 2026-12-08 | EL-b1 as built: the lab page; the embedded lab moved to EL-b2 |
| 0.4 | 2026-12-08 | EL-b2 as built: starting circuits and the lab on lesson and topic pages |
| 0.5 | 2026-12-08 | EL-c1 as built: the circuit diagram view; EL-c split into four parts |
| 0.6 | 2026-12-08 | EL-c2 as built: the meter (volts between holes, current through parts, Ohm's law) |
| 0.7 | 2026-12-08 | EL-c3a as built: the micro:bit and motor driver in the tray; a saved program drives the pins; EL-c3 split in two |
| 0.8 | 2026-12-08 | EL-c3b as built: the program reads the circuit (simulator patch 0007) |
| 0.9 | 2026-12-08 | EL-c4 as built: building in the diagram view (parts placed where they join nothing, Join two lines) |
| 0.10 | 2026-12-08 | EL-d1 built: My circuits (up to 30 saved by name on the phone, each with its chosen program) and Print wiring (an A4 sheet: board with numbered wires, parts, wires, what to buy with catalogue rand ranges; a battery counts as AA cells plus a holder). |
| 0.11 | 2026-12-08 | EL-d2 built: a starting circuit (`content/circuits/<id>.json`) can have `goal`, 1–5 checks by kind of part: `on` (led, buzzer or motor lit, sounding or turning and not broken), `max_ma` (every part of the kind at most N mA), `safe` (no problems), `only_when_pressed` (on with every button pressed, off with every button released). A Challenge panel ticks each check as the circuit changes. |
| 0.12 | 2026-12-08 | EL-d3 built: a circuit as evidence. A lesson with `lab` can set `evidence.circuit` (required or optional; a program, photos and a circuit come to at most 6 files). The hand-in screen offers the lesson's own lab circuit, then My circuits; only the parts and wires are handed in (not the name given on the phone), as a small JSON file (`robot-for-all-circuit`, version 1) through the files service like a program. The teacher's hand-ins list opens it in the lab with `#open=`, kept apart from the teacher's own lab circuit. School tasks don't ask for circuits yet. |
| 0.13 | 2026-12-08 | EL-e1 built: lab circuits in the back office (Content → Lab circuits: parts, challenge, open in the lab on the drafts preview; reviewed like badges with their own checklist, no build test; migration 0126) and on the withdrawn list; circuit files gain `reviewed_by` (a published one names its reviewer). EL-12: the lab page is measured in CI against 120 KB; the program code it needs (Python from a saved program, no Blockly) and the simulator settings are their own small chunk, so the lab no longer loads the block editor (344 KB → about 70 KB). |
| 0.14 | 2026-12-08 | EL-e2 built: five lab lessons for Grades 4–6 (`p2-lab-01`–`05`: an LED with a resistor, a doorbell, two lights in parallel, a fan with a switch, a light sensor), each with its own starting circuit and challenge (`content/circuits/lab-*.json`, `in_review`) that the learner fixes, and `evidence.circuit: required`. Challenge checks gain `count` on `on` (how many of that part are lit, 1–5) and `only_when_light` (on in bright light, off in the dark); `only_when_pressed` now works with switches as well as push buttons. |
| 0.15 | 2026-12-08 | EL-e3 built: five lab lessons for Grades 7–9 (`p2-lab-06`–`10`: a pin with a resistor, a traffic light, a button with a pull-down, an LDR voltage divider on an analog pin, a motor driver with its own battery and a common ground), each with a starter program and a starting circuit (`in_review`); the ten lab lessons join their Electronics topics' own lessons, so the topics and the maps' parts lead to them. EL-e done. |
