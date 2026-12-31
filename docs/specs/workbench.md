# Spec: Workbench (Build it, Wire it, Code it, Drive it)

> **Version:** 0.2 · **Date:** 2026-12-31 · **Owner:** Rashid Ishmail · **From:** the planning chat (RFA Brainstorming); Claude Code builds.
> **Status:** approved to build as a **plus, switched off** (owner, 2026-12-30 20:09): behind its own switch, **not in the menu**; the owner opens it by its link. When the owner is happy it gets a menu entry (WB-MENU, a later owner decision).
> **Mock-ups:** shown to the owner in the planning chat on 2026-12-30 (the build bench, tap-to-place parts, Wire it with a distance sensor, Code it, Drive it, the crank rhino's Try it, the AI car). They are sketches: build with the revamp kit (`docs/design/revamp/`) and the copy-the-kit rule, never their hand-drawn shapes.
> **Inspired by:** two outside 3D robot simulators the owner shared (RoverKit, a YouTube Arduino simulator). We take the journey, not the 3D.
> © 2026 Rashid Ishmail. All rights reserved.

## 1. Why

Our pieces exist but sit on separate pages: lessons with build steps, the electronics lab, the code editor, the simulator, robot profiles, submissions. **Workbench joins them into one path per robot**, phone first:

**Build it → Wire it → Code it → Drive it → Send to my car.**

Cardboard-only builds (Phase 1) use two steps: **Build it → Try it.** The AI car uses **Teach → Train → Drive it.**

It gives the platform one clear story to show (cardboard to code to a moving robot) and teaches the why at each step: why a bushing, why a motor driver, why a shared ground, why your program turned right.

## 2. Owner decisions (2026-12-30)

1. The name is **Workbench**; the steps are **Build it, Wire it, Code it, Drive it** (Phase 1: **Build it, Try it**).
2. **A plus, off by default:** its own site feature switch and module, `workbench`, **off on the live site**. On the drafts site it is on for the owner and team.
3. **Not in the menu** (bottom menu, Menu page, Lessons, lesson pages) until the owner decides (WB-MENU ⏸). It is reached only by its link, `/workbench/`, and by direct links to a build (`/workbench/<build>/`). `noindex` while off the menu.
4. **No 3D.** Our 2D robot world and line art; light on data and fine on cheap phones.
5. **First builds:** the starter car base, the obstacle rover, Mpho the open-back rhino robot, and the crank-powered waving rhino (Phase 1, Try it). The **AI car** is a later build (WB-e), and only once AI Lab is switched on.

## 3. The steps

### 3.1 Build it (WB-1 to WB-6)

| ID | Requirement |
|---|---|
| WB-1 | **Step cards.** The build is split into steps, one card each: step number (*Step 3 of 8*), a short title, the step's picture with the **new part highlighted in gold**, numbered callouts explained in the text (pictures carry no words, CLAUDE.md §6), the parts for this step, and *Done, next* / previous. A progress bar of steps at the top. |
| WB-2 | **Parts tray** from the lesson's `parts` list (catalogue ids), with counts that go down as parts are fitted and the lesson's cheap stand-ins shown (*No caps? Card circles work*). |
| WB-3 | **Tap to place, never drag.** Tap a part in the tray, then tap a glowing spot on the base. Only the spots for the chosen part glow. A wrong spot gives a hint that names what the spot is for, never a fail. Works by keyboard (spots are buttons). Matches Junior's tap-to-add. |
| WB-4 | **Order rules with reasons:** a part that needs another first says why (*Fit the straw bushing first, so the axle has something to turn in*). Each part fitted says what it does. |
| WB-5 | **Tools tab** (scissors, ruler, glue…): tapping a tool explains how to use it for this step; tools are never placed. Adult-help notes from the lesson's `safety` show on the step where they matter. |
| WB-6 | **Photo of my build** on any step uses the submission kit (faces blurred as today); optional. |

### 3.2 Try it (Phase 1 only; WB-7, WB-8)

| ID | Requirement |
|---|---|
| WB-7 | **Predict first:** the lesson's Predict question as 2–4 choices; the mechanism can't be moved until a choice is made. |
| WB-8 | **Move the mechanism:** a slider (and *Spin it for me*) turns the crank, gear or lever; the drawing moves; counters show what matters (crank turns and nods; input and output gear turns). After the first full cycle it says whether the prediction was right and why. A **Modify** card sends the learner back to the real build. Reduce motion jumps to the finished result. |

### 3.3 Wire it (WB-9 to WB-13)

| ID | Requirement |
|---|---|
| WB-9 | **Tap pin to pin:** tap a pin, then the pin it joins; a wire is drawn (red power, black ground, gold signal). Undo last wire. Every pin is a keyboard button with a spoken name (*micro:bit P0*). |
| WB-10 | **Checklist** grouped by part (*Motor*, *Sensor*), each line a wire in plain words (*micro:bit GND to driver GND (shared ground)*), ticked as it's made. |
| WB-11 | **Hints for the classic mistakes:** battery joined to itself (short circuit); battery into the micro:bit (4.5 V can damage it; it works on 3 V); motor straight on a micro:bit pin (too weak); motor straight on the battery (code can't stop it); sensor powered from the battery (power it from the micro:bit's 3V so its echo is safe); sensor wired to the driver. |
| WB-12 | **Test it** checks each part on its own (*The sensor works (34 cm ahead). The motor needs 2 more wires.*). |
| WB-13 | **Built on the electronics lab:** Wire it is a guided view over the lab's circuit model and its 6 V cap (`docs/specs/electronics-lab.md`), not a second engine; a *Open in the full lab* link opens the same circuit there. Batteries only, low voltage, never coin cells, never mains (CLAUDE.md §8). |

### 3.4 Code it (WB-14 to WB-16)

| ID | Requirement |
|---|---|
| WB-14 | **The existing code editor** opens with the build's starter program and robot profile; programs give orders (*drive forward*, *distance ahead*), never pin numbers (ADR-0008). Blocks and the Python view as today. |
| WB-15 | **New blocks:** *distance ahead (cm)*, *look left* and *look right* (a servo-mounted sensor turns, returns the distance), with MicroPython output and robot-profile mapping; the simulator implements them. |
| WB-16 | **Predict card** from the lesson before Run; *Drive it* and *Send to my car* (the existing WebUSB flashing) at the bottom. |

### 3.5 Drive it (WB-17 to WB-22)

| ID | Requirement |
|---|---|
| WB-17 | **Distance sensor in the simulator:** boxes in robot worlds are detected by the sensor's beam (shown faintly in gold); worlds can hold boxes as well as lines (`content/worlds` format, checked). The current `distance` reading (distance travelled) is kept under its own name. |
| WB-18 | **Live readouts** (2×2 tiles): distance ahead, speed, where the sensor is looking, line under the robot; they update only when they change. |
| WB-19 | **What my robot is doing:** a plain-words log beside the world (*Box ahead at 21 cm. Stopping.* / *Looking left: 30 cm. Right: 131 cm.* / *Turning right, more room there.*), written by the simulator from the program's calls and sensor readings, through i18n; the last 30 lines kept; the same idea as the lab's serial log. |
| WB-20 | **I drive / My code drives:** a drive pad (forward, back, left, right, stop) to drive the course by hand first, then a switch to let the program drive it. |
| WB-21 | **Follow camera:** a *Follow* chip keeps the robot centred and zoomed in the 2D world. |
| WB-22 | **Goal and challenge:** a world can set a goal (reach the zone, avoid every box, follow the line to the end); reaching it ticks the lesson's `program_checks` goal. |

### 3.6 The AI car (later, WB-23)

| ID | Requirement |
|---|---|
| WB-23 | **Teach → Train → Drive it** with AI Lab's movement trainer (four poses, 10 examples each, trained on the device, nothing leaves it); *AI thinks* and *How sure* tiles; blocks *when AI hears {move}*; on the real car, a hand-held micro:bit sends by radio. Behind the `ai_lab` switch as well as `workbench`; not built until AI Lab is switched on. |

## 4. Data: one file per build

`content/workbench/<build>/build.json`, checked at build (Zod), words in `content/i18n` as `wb_<build>_…`:

- `lesson`: the lesson id it belongs to (parts, safety notes, Predict question and pictures come from the lesson; no copies);
- `kind`: `cardboard` (Build it, Try it) | `robot` (all four steps) | `ai` (WB-23);
- `steps`: ordered; each with its picture (SVG without words, from the lesson's images or the revamp kit), the part ids fitted in it and their `spots` (x, y on the picture, the part id, `needs` another part first);
- `try` (cardboard): the mechanism (`crank` | `gear` | `lever` | `linkage`), its counters and the Predict question's answer;
- `wires` (robot): the parts on the board (a micro:bit, a driver, a motor, a battery box, sensors from `content/parts`), their pins and the wires the checklist needs, grouped;
- `robot`: the robot profile id; `program`: the starter program; `world`: the robot world.

A lesson links to its build with an optional front-matter field `workbench: <build>` (shown only when the switch is on and once the menu decision is made; until then no lesson shows the link). Teachers and content editors add builds without touching code; the back office review flow and the withdrawn list cover builds like worlds.

## 5. Rules

- **Switch and module** `workbench` (site feature switch, off on live; module in `packages/modules`); the server and the build both honour it; with it off, `/workbench/` shows the standard *not available* page on the live site.
- **Copy-the-kit rule** (`docs/design/revamp/README.md`): the revamp tokens, `BuildTicket`, `LineArt` with `apps/web/src/revamp/art`; no new colours or shapes; no angles, no orange; the gold line art for highlights.
- **Phone first** (360 px), CSP (no style attributes), i18n for every string, WCAG 2.2 AA (every spot and pin a button, live region for hints and results), reduce motion and lite mode, **offline after first visit** (builds, pictures and the simulator cached).
- **Data:** first screen of `/workbench/<build>/` under 60 KB; the simulator loads only on *Drive it*.
- **No personal data;** progress is kept with the learner's existing progress; photos only through the submission kit.
- **Safety:** every electrical build is battery-only and low voltage, checked by the lab's 6 V cap; safety notes from the lesson shown on their step.

## 6. Threat notes

No new accounts, payments or messaging. Photos reuse the submission kit (faces blurred). Builds are content, reviewed before publishing. The AI car keeps training data on the device (AI Lab rules).

## 7. Acceptance criteria

1. With `workbench` off on the live site, `/workbench/` shows *not available* and no menu, lesson or page links to it (tests).
2. On drafts, `/workbench/` lists the first builds; each opens on its first step (e2e at 360 px).
3. A part can only be placed on a spot for it, in its order; a wrong spot shows the hint (unit and e2e).
4. Wire it: each classic mistake shows its hint; *Test it* reports each part on its own (unit).
5. The obstacle rover's program avoids the boxes in its world in the simulator, and the log shows its decisions (e2e).
6. The crank rhino's Try it needs a prediction first and reports one nod per turn (e2e).
7. Keyboard only: a build can be completed without touch (e2e).
8. Offline: a visited build reopens with no connection (offline test).

## 8. Slices

1. **WB-a: the frame and Build it** (WB-1 to WB-6, §4 data, §5 switch): `/workbench/` and `/workbench/<build>/`, step cards, tap to place, tools; first build data for the starter car base and the crank rhino.
2. **WB-b: Try it** (WB-7, WB-8): the crank rhino's mechanism, counters and Predict.
3. **WB-c: Wire it** (WB-9 to WB-13): the guided view over the lab, checklist, hints, Test it; the starter car's and obstacle rover's wiring.
4. **WB-d: Code it and Drive it** (WB-14 to WB-22): the distance sensor and look blocks, readouts, the log, the drive pad, the follow camera, goals; the obstacle rover and Mpho the rhino robot end to end.
5. **WB-e: the AI car** (WB-23) ⏸ until AI Lab is switched on.
6. **WB-MENU** ⏸ owner decision: add Workbench to the menu and lesson pages.

## 9. Open questions

1. ~~Which servo and sensor parts go in the catalogue for *look left / look right*~~ Answered 2026-12-31 (`docs/parts-servos-sensors.md`): the RCWL-1601 3 V ultrasonic (`ultrasonic-3v`) on an SG90 micro servo (`micro-servo`) with a pan bracket, plus a `bump-switch`; added by CAT-a. The 5 V HC-SR04 is never used with the micro:bit.
2. Whether the Sakha kit's builds carry a *Works with Sakha* badge in Workbench (brand rule allows it).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-31 | §9.1 answered: look left and right parts (CAT-a) |
| 0.1 | 2026-12-30 | First version from the owner's brainstorm with mock-ups: Build it, Wire it, Code it, Drive it (Phase 1: Build it, Try it); a plus behind the `workbench` switch, off and out of the menu; first builds; AI car later |
