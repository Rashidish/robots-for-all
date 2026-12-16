# Spec: Digital electronics lab (build and test circuits on screen)

> **Version:** 0.30 · **Date:** 2026-12-15 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-02: build everything that needed a spec; defaults as recommended)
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

## 12. Version 2: easier to use, more boards, evidence and board IDs (owner, 2026-12-13)

The lab works but is hard to use on a phone: in the top view the micro:bit's pins can't be seen. The owner reviewed two desktop simulators (a SimulIDE-style board block with labelled pins, and a Tinkercad-style parts drawer with code and Start beside the circuit) and mock-ups in the planning chat (phone screens: parts library, breakout view, breadboard view of the night light and alarm). We take the ideas, not their code or artwork (SimulIDE is GPL desktop software; Tinkercad is Autodesk's).

### 12.1 Three linked views

| ID | Requirement |
|---|---|
| EL-13 | **Breakout view (the default for wiring):** the controller drawn as a large board with every usable pin labelled on its edges (micro:bit: P0, P1, P2, 3V, GND; *Show all pins* adds P3–P16, P19, P20). Wires are drawn from a part's leg to a named pin, coloured by job (red 3 V or battery +, black GND, one colour per signal pin) and tagged with the pin's name. |
| EL-14 | **Breadboard view (build it for real):** the same circuit laid out on a 30-row breadboard (columns a–j, centre gap, two power rails each side) with the controller in an edge breakout, parts in holes and jumper wires in the same colours. Tapping a hole highlights every hole joined to it. Learners can also build here; the other views follow. |
| EL-15 | **Diagram view** (existing, CAPS symbols) stays the third view. A change in any view shows in all three at once; one circuit file behind them. |
| EL-16 | **A view switch** at the top (Breakout · Breadboard · Diagram), remembered per learner; Junior and Grade 3–5 lessons can lock the lab to one view. |

### 12.2 Parts library

| ID | Requirement |
|---|---|
| EL-17 | **Picture library** as a bottom sheet: search, the five Electronics families as tabs (brain, senses, muscles, nerves, power), each part with a picture from the parts catalogue, its voltage and a one-line job. A long-press opens its Electronics topic card. |
| EL-18 | **The lesson's kit first:** a lesson opens the library filtered to its parts (*Show all parts* lifts it). Mains, coin cells and 9 V batteries are never in the library (CLAUDE.md §8). |
| EL-19 | **Simple drawings, loaded when used:** part pictures are small SVGs fetched the first time a part is placed and cached for offline; the lab stays under its 120 KB budget (EL-12) before any part is placed. |

### 12.3 Connecting parts (phone first)

| ID | Requirement |
|---|---|
| EL-20 | **Tap to place:** a part tapped in the library lands in a sensible free spot; drag to move, tap to rotate. |
| EL-21 | **Tap a leg, then pick where it goes:** a large list (pins, another part's leg, *add a resistor in between*); legs are named for learning (*+ long leg*, *– short leg*). Unsafe or meaningless choices are greyed out with a reason (*an LED straight to 3V would burn out*). The wire draws itself. Dragging a wire is offered on tablets and laptops as well. |
| EL-22 | **Connect all grounds** in one tap; **undo and redo**; two-finger zoom and pan; landscape mode. |
| EL-23 | **Status bar:** *All connections check out*, the total current, and the first problem with a **Fix** button. Problems are explained in plain words (*the LED is backwards*; *no resistor, a real LED would burn out*; *the two + rails are joined: the battery would feed the micro:bit*; *grounds aren't joined*). |
| EL-24 | **Guided build:** a starting circuit can list its steps; a faint outline shows where the next part goes and the step is checked before the next one opens (*Step 3 of 5*). Teachers can switch guidance off for a task. |
| EL-25 | **Pin facts:** tapping a pin shows what it can do (digital, analogue, touch, servo) and warns when it is shared with the LED display or buttons. |
| EL-26 | **Separate power for motors and servos** is taught: a servo or motor on the micro:bit's 3 V raises a warning and suggests a battery pack (at most 6 V) with grounds joined and the + rails apart. |

### 12.4 Code beside the circuit

| ID | Requirement |
|---|---|
| EL-27 | **Code panel** slides up over the circuit (Blocks or Python, as the lesson's track), with one large **Start/Stop**; LEDs light, servos turn and buzzers sound live. |
| EL-28 | **Sensors to play with while running:** drag a hand to the distance sensor, sliders for light and temperature, tap buttons, tilt the phone for the accelerometer (or a slider where tilt isn't available). |
| EL-29 | **Serial window:** a panel that shows, in real time, what the program prints (`print` in Python, a *serial write* block): from the simulator, and from a real board over WebUSB or Web Serial. Text and a **live graph** of numbers (up to 3 lines), pause, clear, and **save as CSV** to the phone (and attach to a hand-in). Nothing is sent to our servers unless the learner attaches it. |

### 12.5 Snapshots for hand-ins, challenges and competitions

| ID | Requirement |
|---|---|
| EL-30 | **Snapshot:** one tap saves the circuit's three views as pictures (breakout, breadboard, diagram; PNG made on the device) together with the program and the circuit file. |
| EL-31 | **Hand it in anywhere:** a snapshot can be attached as evidence to an assignment (submissions, `evidence.circuit`), a challenge, a competition entry or a community project, alongside the code; the receiving teacher or judge opens the circuit live in the lab, not only the pictures. Optionally the last serial log (EL-29). |
| EL-32 | **Snapshots are checked like other evidence:** no names or faces (they contain none), size limits from the modules limits (MOD-22), and a competition can require *circuit + code + snapshot*. |

### 12.6 More controllers and extension boards

| ID | Requirement |
|---|---|
| EL-33 | **Controller profiles:** the lab, simulator and flashing read the controller from a profile (`content/controllers/<id>.json`: pins and their abilities, voltage, how to flash, price from the parts catalogue), like robot profiles (ADR-0008). micro:bit V2 first; then **Raspberry Pi Pico** (MicroPython, UF2 copy or Web Serial) and **ESP32** boards (MicroPython over Web Serial), chosen because they cost a fraction of a micro:bit. All run MicroPython, so lessons and programs carry over (ADR-0005). Adding a controller is a profile plus review, not new code. |
| EL-34 | **Extension boards as parts:** motor and servo boards (for example the robot boards on the controller shortlist) as library parts with their own pin maps, built-in motor drivers and battery inputs; the lab knows which pins they take. Which boards appear follows the owner's board decision. |
| EL-35 | **Programs stay portable:** robot calls through robot profiles (ADR-0008) mean the same block program drives a micro:bit or a Pico robot; a lesson names the controllers it supports. |
| EL-36 | **An ADR** records the controller-profile format and the flashing route for each controller before EL-33 is built. |

### 12.7 Board IDs for impact reporting

Owner (2026-12-13, corrected the same day): capture the ID of every controller connected anywhere on the platform for impact reports to donors and foundations. **A board ID is never linked to a person.** It is linked to the organisation and its context (school, club, foundation, funder, sponsor, province, age band); where there is no organisation, it is tagged as an individual adult (18+).

| ID | Requirement |
|---|---|
| EL-37 | **Board ID:** when a real controller connects (flashing, serial window, Build together, competitions), the platform reads its hardware ID: the micro:bit's USB serial number or device ID, a Pico's unique ID, an ESP32's MAC address (read by our firmware). A browser can't read a phone's or laptop's own MAC address, and we don't try. |
| EL-38 | **Never linked to a person:** stored as a keyed hash (never the raw ID) with the controller model, first and last seen dates and its **context**: the organisation (school, club, foundation, event organiser) and that organisation's funder or sponsor, programme, province, and the age band and grade band of the class or group it was used in. No account, name, nickname or learner record is stored with it. |
| EL-39 | **No organisation:** a board connected outside any organisation (a personal account) is tagged **individual, 18+**, with province and age band only if the person gave them at enrolment; still never linked to the person. Boards used by children always come through an organisation or family group, counted under that context. |
| EL-40 | **Reports, counts only:** boards in use by organisation, funder, sponsor, programme, province, age band, controller model and month; active boards this term; kits sponsored against kits in use (kit store, sponsor a kit); individual 18+ boards as one group. Groups under 10 hidden (impact reporting). Available in impact, foundation and donor reports. Behind the `board_register` legal switch until the lawyer confirms (lawyer review §3.4); an organisation can mark its boards lost or stolen. |
| EL-41 | **Board code:** each board gets a short code anyone can read, made from its hash (for example `B-7Q2K`; letters and digits that can't be confused), shown when a board first connects inside an organisation and on the Boards page. Teachers write it on a sticker; Sakha kits and sponsored kits arrive with the code printed on the base. The code alone reveals nothing: it maps to the stored hash, never to the raw ID or a person. |
| EL-42 | **Boards page:** in the organisation's console (school, club, event organiser; a foundation's admins see their centres'; parents see their family group's): each board's code, model, first and last seen, and the class or group it was last used in (never a learner). Buttons *Mark lost or stolen* and *It's back*. |
| EL-43 | **Who may report:** only the organisation's admin (or the family group's parent), with a reason (lost, stolen, broken); every report is in the audit log. A lost flag expires after 12 months unless renewed. An individual adult (18+) reports by typing the board code on a short form; without the code there is nothing to report. When an organisation marks many boards lost at once (5 or more in a week), a back-office admin checks for misuse before any notice is sent. |
| EL-44 | **A lost board reappears:** the platform **never reveals where**. The owner sees only *seen again* and the month: no organisation, school, province, age band, or whether it is with a family or a school. The board keeps working: no blocking, no warning to the person using it, no tracking or location look-up (they may have bought it second-hand in good faith). |
| EL-45 | **The finder:** only the adult admin of the organisation where it connected (or the parent in a family group) sees a neutral notice: *This board is listed as lost by its owner. You can return it through Robots For All.* Learners and children never see a notice. Shown once, then on the Boards page only. |
| EL-46 | **Return through us:** the finder taps *Return*; we ask the owner. Contact details are exchanged only if both agree; otherwise we arrange a courier between them, or nothing happens. Either side can decline without giving a reason, and a decline tells the other side nothing more. |
| EL-47 | **Stolen boards and the police:** nothing is released except on a lawful request approved by the lawyer (lawyer review §3.4); what we hold is a hashed ID and an organisation context, never a person. In impact reports a board that reappears counts once, in its new context; the old organisation's *kits sponsored against kits in use* shows it as lost. All of EL-41 to EL-47 sits behind `board_register`. |

### 12.8 Work plan (queued in `docs/next.md`)

- **EL-f** three linked views, view switch, breakout view, breadboard view (EL-13 to EL-16).
- **EL-g** parts library, tap to place, tap-a-leg connecting, grounds, undo, status bar and plain-words problems, pin facts, power warnings (EL-17 to EL-23, EL-25, EL-26).
- **EL-h** guided build, code panel, sensors while running, serial window (EL-24, EL-27 to EL-29).
- **EL-i** snapshots and hand-ins to assignments, challenges, competitions and projects (EL-30 to EL-32).
- **EL-j** ADR for controller profiles, then Pico and ESP32 profiles, extension boards (EL-33 to EL-36).
- **EL-k** board IDs: hashed IDs with their context (organisation, funder, sponsor, province, age band), never a person; individual 18+ tag; counts in reports behind `board_register` (EL-37 to EL-40).
- **EL-l** board codes, the Boards page, reporting lost or stolen boards, and returns through us without revealing where a board reappeared (EL-41 to EL-47); after EL-k.

### 12.9 Acceptance criteria (version 2)

1. On a 360 px phone a Grade 5 learner wires the night light and alarm (LED, button, light sensor, servo, buzzer) by tapping only, with no wire mistakes left unexplained.
2. Switching views shows the same circuit; building on the breadboard updates the breakout view.
3. A servo on 3 V raises the power warning; joining the two + rails is caught.
4. The serial window graphs a light sensor live from a real micro:bit and saves a CSV.
5. A snapshot (three pictures, code, circuit) is handed in to an assignment and a competition entry, and opens live for the teacher or judge.
6. A program written for the micro:bit runs unchanged on a Pico robot profile.
7. The impact report shows boards in use per organisation, funder, province and age band, with no raw IDs and no board linked to any person.
8. A school marks board `B-7Q2K` lost; when it connects at another organisation, the school sees only *seen again* and the month, the other organisation's admin sees the return notice, its learners see nothing, and contact details are exchanged only after both agree.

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
| 0.16 | 2026-12-13 | §12 version 2 (owner, planning chat): three linked views (breakout, breadboard, diagram), parts library, tap-to-connect, plain-words checks, guided build, code panel, serial window, snapshots for hand-ins and competitions, controller profiles (Pico, ESP32) and extension boards, board IDs for impact reports, never linked to a person (EL-13 to EL-40); EL-f to EL-k queued |
| 0.30 | 2026-12-15 | EL-i3c built (EL-29, EL-31): a snapshot keeps the lab's last serial log as CSV (`serial`, from `rfa-lab-serial`) when the circuit has a micro:bit, and My snapshots offers *Save the serial log (CSV)*. A lesson hand-in with a circuit offers *Add the last serial log too* (off until ticked): the chosen snapshot's log, or the lab's last log on the phone, goes as a small JSON file (`robot-for-all-serial`, at most 100 KB) at position 18; the teacher's list shows it and saves it as CSV. A serial log can hold words the program printed, so it never goes into a community project. EL-i3b (challenges and competitions) waits for the competitions spec to say how a circuit entry is judged (`docs/next.md`, Notes from the build). |
| 0.29 | 2026-12-15 | EL-i3a built (EL-31, EL-32, community projects): a learner sharing a lesson hand-in that carries a circuit (the file at position 14) can tick *Share my circuit too*; a snapshot's three pictures were already the hand-in's photos. Migration 0217 adds `circuit_item` to `library_projects`: the gate holds back any file that isn't the hand-in's own circuit (reason `circuit`), adults share none, the judge's run carries its key and the judge service (`circuitFileOk` in `apps/helper/src/judge.ts`) checks it is the lab's format with only its part kinds, short ids, holes and numbers, so it can't carry a name; the public files route serves it like the program, and the project page has *Open the circuit in the lab*. Challenges and competition entries come with EL-i3b, the serial log with EL-i3c. |
| 0.28 | 2026-12-15 | EL-i2 built (EL-31, EL-32, lessons): where a lesson asks for `evidence.circuit`, the hand-in screen lists the phone's snapshots after the lesson's circuit and My circuits. Choosing one shows its three pictures; handing in sends the circuit file (position 14, as before) and the three pictures as photos at positions 15 to 17 (source `editor`, shot `lab-breakout`, `lab-board`, `lab-diagram`). Each picture goes through the same steps as a photo: shrunk, checked for faces (and blurred where one is found, which can happen to a part that looks like a face), re-encoded without metadata, and held to the same per-file size and storage quota. No database change: a lesson hand-in already allows 12 files. The teacher sees the pictures with the other photos and opens the circuit live as before. School tasks don't take circuits yet; challenges, competitions, projects and the serial log come with EL-i3. |
| 0.27 | 2026-12-15 | EL-i1 built (EL-30): the lab's *Snapshot* button keeps the circuit's three views as PNG pictures made on the phone (each view is shown for a moment and drawn at 1,080 px wide, its colours copied onto the shapes as SVG attributes, which the site's CSP allows), with the circuit and, when a micro:bit is on the board, the chosen program as MicroPython (`apps/web/src/lab/snapshot.ts`). *My snapshots* lists them on the phone (IndexedDB, the newest 12): the three pictures, each a link to save it, *Open circuit* and *Remove*. A snapshot file holds the circuit and the program's code only, never a name. Handing snapshots in follows as EL-i2 (assignments, the teacher opens the circuit live) and EL-i3 (challenges, competitions, projects; size limits; a competition can require circuit + code + snapshot). |
| 0.26 | 2026-12-15 | EL-h2b1 built (EL-27): the **code panel**. *Write the code here* slides the code editor up over the bottom of the lab, the circuit still in sight above it; the editor runs at `/code/lab/` (the same editor with no header, footer or menu, which only our own pages may frame) and opens the program chosen in the lab. One large **Start/Stop** runs the program the editor has open (after its last change is saved), and the lab's program list follows the editor as it saves. The program keeps its own Blocks or Python. The hand on a distance sensor (rest of EL-28) waits for a distance sensor part (EL-h2b2). |
| 0.25 | 2026-12-15 | EL-h2a built (EL-28, the micro:bit's own sensors): while a program runs in the lab, the micro:bit panel shows the sensors the on-screen micro:bit has (light, temperature, sound, tilt, compass) as sliders, a *shake* button and the other gestures, and *Tilt the phone to tilt the micro:bit*, which sets the accelerometer from the phone's tilt at most 10 times a second (a phone that asks first, such as an iPhone, asks on the tap; if it says no, the sliders stay). The controls are shared with the code editor (`SimSensors.svelte`, `apps/web/src/sim-sensors.ts`), and the editor's simulator now uses them too. The code panel (EL-27) and the hand on a distance sensor wait for EL-h2b; the lab has no distance sensor part yet. |
| 0.24 | 2026-12-15 | EL-h3 built (EL-29): the micro:bit panel has a *Serial window* (`LabSerial.svelte`, `apps/web/src/lab/serial.ts`). It shows the last 50 printed lines, and a graph of the last 100 lines with numbers (up to 3 numbers a line, each line with its own colour and dash; a line that is mostly words isn't graphed). *Pause*, *Clear* and *Save as CSV* (seconds, the line, then a column per number) work on the phone; *Connect a real micro:bit* reads a plugged-in board's printing over WebUSB where the browser has it. The log keeps the last 500 lines and is kept on the phone only (`rfa-lab-serial`), for attaching to a hand-in with snapshots (EL-i). Built before EL-h2 since it needs no new editor. |
| 0.23 | 2026-12-15 | EL-h1 built (EL-24): a circuit file can have `guide`, a list of up to 12 steps, each naming 1 to 4 of the circuit's parts or wires by id (checked at build: each id in the circuit, once). The lab shows *Step by step* with a *Build it step by step* button, so the starting circuit still opens whole; the button takes the guided parts and wires out (undoable), opens the breadboard, and shows *Step n of m*, the step's parts with their holes, and a dashed outline where each goes. A step is built when the same kind of part is in the same holes (a resistor, button or switch either way round; the resistor's ohms and the battery's volts must match) or a wire joins the same two holes; the next step opens only then. *Stop the guide* hides it; *Start again* goes back to the whole circuit. The back office shows how many steps a circuit has. Teachers switching the guide off for a task comes with assignment settings (EL-h4). |
| 0.22 | 2026-12-15 | EL-g4 built (EL-22): two fingers zoom the breadboard from 1 to 3 times its size, keeping the spot between the fingers under them, and pan it as they move (`apps/web/src/lab/pinch.ts`); one finger still scrolls, and the page itself doesn't zoom on the board. Bigger and Smaller go in halves up to 3 times. On a phone turned sideways (landscape, at most 600 px high) the tools sit on the left and the board on the right. Zoom stays on the breadboard; the breakout and diagram views fit the screen as before. |
| 0.21 | 2026-12-14 | EL-f2 built: the lab opens in Breakout first, now that wiring works there (EL-g1); a learner's last view is still remembered. A lesson with a `lab` can set `lab_view: breakout \| board \| diagram` to lock the lab to one view: the view switch is replaced by a line saying which view the lesson keeps, and tools that work only in another view are hidden (Wire when locked to Breakout; the meter's probes unless locked to the breadboard). *Light an LED safely* (p2-lab-01, Grades 4–5) is locked to the breadboard, since it teaches placing a resistor on one. Not limited by grade: any lesson can lock. |
| 0.20 | 2026-12-14 | EL-g2 built: the parts library (`LabLibrary.svelte`, `apps/web/src/lab/library.ts`) as a modal sheet from the bottom. Each lab part sits in one family (the resistor and motor driver under nerves, the switch under senses, as inputs), with its working voltage and a one-line job. The kit is the starting circuit's parts plus the parts of the page's Electronics topics (`electronics` on a lesson, the topic itself on a topic page). The long-press is a visible *About this part* link instead, which works with a keyboard and a screen reader. Pictures are the topics' own, published at `/electronics/<topic>/picture.svg`; all of them are fetched the first time the sheet opens and kept by the service worker, so the library works offline afterwards and costs nothing before. *Add* places the part where it joins nothing, in every view. Two-finger zoom and landscape follow as EL-g4. |
| 0.19 | 2026-12-14 | EL-g3 built: the status bar (`apps/web/src/lab/status.ts`) shows the first of the engine's problems and the lab's own warnings, with a Fix that turns a backwards LED round, joins the grounds, undoes the last change or shows the part, and the current drawn from battery packs (the micro:bit's own supply isn't counted yet). The lab's warnings: a battery's + on the micro:bit's 3V, a battery in use with its − apart from GND, and a motor or driver's VM on a micro:bit pin (EL-26); the starting circuit of *Motor driver* shows the motor warning, as the lesson intends. Pin facts (`apps/web/src/lab/pin-facts.ts`) for every micro:bit pin, for a teacher to check against the V2 pinout (test plan B301). Servos aren't lab parts yet, so their warning comes with the part. |
| 0.18 | 2026-12-14 | EL-g1 built: tap a leg, then pick where it goes, in the breakout view (`legChoices` and `joinLeg` in `apps/web/src/lab/breakout.ts`). A choice is greyed when it joins the part to itself, when a strip is full, or when the circuit solved with the new wire has a problem it didn't have before, so the reasons follow the engine's own checks. The wire runs between free holes (or to a clip on an off-board pin), so nothing in place moves. *Add a resistor in between* places a resistor where it joins nothing, joins one leg and asks where the other goes. *Connect all grounds* joins every micro:bit GND, battery − and driver GND. The library, status bar, pin facts and power warnings follow (EL-g2, EL-g3). |
| 0.17 | 2026-12-14 | EL-f1 built: the breakout view (`LabBreakout.svelte`, layout in `apps/web/src/lab/breakout.ts`) worked out from which points share a node, with the battery pack as the board when there is no micro:bit; the view switch remembered on the phone (`apps/web/src/lab/view.ts`); joined holes highlighted on the breadboard. The breadboard stays the first view until wiring works in the breakout view (EL-g); the view lock is EL-f2 |
| 0.29a | 2026-12-15 | EL-41 to EL-47 (owner, planning chat): board codes, the Boards page, who may report a board lost or stolen, a reappearing board never reveals where, a neutral notice to the finder's admin, return through us with both sides' consent, police requests only via the lawyer; EL-l queued |
