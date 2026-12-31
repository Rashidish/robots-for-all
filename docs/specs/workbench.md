# Spec: Workbench (Build it, Wire it, Code it, Drive it)

> **Version:** 0.3 · **Date:** 2026-12-31 · **Owner:** Rashid Ishmail · **From:** the RaF Marketing / design chat (its v0.2, project doc `claude/workbench-spec_v0.2.md`) and the planning chat (RFA Brainstorming); Claude Code builds.
> **Status: spec only. Nothing goes on the platform** (owner, 2026-12-31 19:24). Workbench stays **separate**: behind its own `workbench` switch, **off on live**, **not in the menu**, `noindex`, reached only by its link on the drafts site. The public page (§11) is a **draft, not published**; the owner will come back to it before anything changes.
> **Mock-ups:** the private design canvas *Workbench: Build it and Machines* (25 boards, named in each section below), plus the first nine in `docs/design/workbench/mockups/`. They are mock-ups: build with the revamp kit (`docs/design/revamp/`) and the copy-the-kit rule.
> **How to read this file:** Part A (§1 to §17) is new in this version and wins wherever it differs. Part B keeps the v0.1 text (with v0.2's answer to the look-left question), which still stands unless Part A changes it. New or changed items are marked **(new)** or **(changed)**.
> © 2026 Rashid Ishmail. All rights reserved.

# Part A: what's new (from the owner's design session, 2026-12-31)

## 1. Why

Workbench joins lessons, the electronics lab, the code editor, the simulator, robot profiles and submissions into **one path per robot**, phone first: **Build it → Wire it → Code it → Drive it → Send to my car.** It is also where a learner **creates their own** build and **plays together** with other learners' robots.

## 2. Owner decisions

**From v0.1 (2026-12-30):** the name and steps; a plus behind the `workbench` switch, off on live; not in the menu (WB-MENU ⏸); no 3D; first builds (starter car base, obstacle rover, Mpho the rhino robot, crank-powered waving rhino); AI car later.

**New (2026-12-31):**
1. **Nothing goes on the platform yet**; the spec and mock-ups stay separate until the owner says so.
2. **2D only, with bends and turns.** The gold progress line and robot worlds may curve; worlds and lessons have bends and turns, so no straight-runs-only rule.
3. **Three lesson kinds** (§3).
4. **Build it places every part**: servos, sensors, battery holders, boards and their marked spots, not only the cardboard. Wire it follows once the build is done.
5. **Predict first locks the machine**: in Machines and every Try it, all interactive controls stay disabled until the Predict question is answered.
6. **Assessment at every stage** (§6), recorded with every answered question, for the adult who matches how the learner joined (teacher, coach or parent).
7. **Physical "I can" items need an adult's Seen or a photo** (§7).
8. **Create my own** (§8): an idea, a plan with a photo of a paper sketch, a free bench, and an engineer's notebook with light structure. Voice notes turn into text **on the phone**; the recording stays on the phone only.
9. **Drive it simulates every sensor** (§9), so learners with no hardware finish in full; each build also says *test this one on your real robot as well*.
10. **Play together** (§10): each learner joins from their **own phone** and drives their **own robot**. **No adult-run rooms, and the adult's device is not the host.** Live voice is allowed under parent control. A join code can go outside the group **only when both parents approve**.
11. **Workbench belongs to the learner** (§5): it works at school, clubs, home and events, and **the learner can use it outside those groups**. A learner whose only account comes through school has the same freedom at home.
12. **The mock-ups may be shown outside the team** (owner, 2026-12-31, to the planning chat), labelled as design mock-ups of a feature in development; the public page (§11) still waits for the owner.

## 3. Lesson kinds (new)

| Kind | Steps | Example |
|---|---|---|
| `build_try` | Build it → Try it. **Try it stays locked until Build it is done.** | Crank-powered waving rhino (boards *RhinoBuild*, *RhinoPredict*, *RhinoTry*) |
| `build_only` | Build it, then the stage check, ending with **Done, next lesson**. | Starter car base (boards *Main*, *Hint*, *Placed*, *Built*) |
| `robot` | Build it → Wire it → Code it → Drive it. | Starter car with motors (board *Car2*), obstacle rover (*DriveIt*) |

`build.json` `kind` becomes `build_try` | `build_only` | `robot` | `ai` **(changed from v0.1's `cardboard`)**.

## 4. The steps

### 4.1 Build it (WB-1 to WB-6, changed)

Part B stands, plus:

| ID | Requirement |
|---|---|
| WB-1a **(new)** | **Every part has a marked spot**: servos, sensors, battery holders, boards, cable ties, standoffs. Each spot is drawn as a dashed outline with a number, and its callout is explained in the text below the picture (*In the picture: 1 motors, fitted · 2 battery holder, now · 3 board, step 7 · 4 sensor, step 8*). |
| WB-3a **(new)** | **States:** a wrong spot shows a hint in Bona's tip card that names what the spot is for; a placed part turns solid with a short *What it does* card and a link to its Machines topic. |
| WB-6a **(new)** | **Built** screen: *All N steps done*, a picture of the finished base, *Try it on the floor* (a real-world check) and *Add a photo of my build*. For `build_only`, it ends with **Done, next lesson**. |

### 4.2 Try it and Machines (WB-7, WB-8, changed)

| ID | Requirement |
|---|---|
| WB-7a **(new)** | **Locked until answered**: before the Predict choice, the slider, *Spin it for me* and the counters are disabled, with the note *Choose an answer to unlock the gears* (or *the crank*). Applies in Workbench and in the Machines library's Try it (boards *Predict*, *Turn*). |
| WB-7b **(new)** | **Try it locked until built** for `build_try`: the progress line shows *Try it · locked* with a lock until the last Build it step is done. |
| WB-8a **(new)** | After the first cycle: *You were right* / *Not quite* with the reason, and a **Modify** link back to the real build (*take the idler out of your real build*). |

### 4.3 Wire it, Code it

As Part B (WB-9 to WB-16). Parts come from the catalogue (`docs/parts-servos-sensors.md`, queue item CAT-a).

### 4.4 Drive it

As Part B (WB-17 to WB-22), extended by §9.

## 5. Workbench home (new)

Boards *Home* (returning learner) and *HomeFirst* (first visit).

| ID | Requirement |
|---|---|
| WB-H1 | **Carry on**: the build in progress, its step and the curved gold progress line, with one gold *Carry on* button. |
| WB-H2 | **Set for you**: builds set by a teacher, coach or family, each tagged with who set it (*Grade 5B*, *Saturday Makers*) and when it is due. |
| WB-H3 | **What do you have?** Nothing / Cardboard / micro:bit / Robot kit. It changes the builds shown and the *You have what you need* tags. It can be changed any time. Nothing means everything works on screen. |
| WB-H4 | **Choose a build**: cards with kind and time. **Create my own** and **Play together** (join code field) cards. **My shelf**: builds, notebook and badges. |
| WB-H5 | **First visit**: *Your Workbench is yours: at school, at a club, at home and at events. Everything you build stays with you.* What do you have? then *Start your first build*. |
| WB-H6 | **Belongs to the learner**: one Workbench per learner across every context. Groups add set builds; they never own or lock it. A school-only account keeps full use at home. Leaving a group keeps the learner's builds and notebook. |

## 6. Assessment at every stage (new)

Boards *StageCheck*, *TeacherReview*, *CoachView*, *ParentView*.

| ID | Requirement |
|---|---|
| WB-A1 | **Stage check** at the end of each stage (Build it, Try it, Wire it, Code it, Drive it): *Your answers in this stage* (the Predict answer, steps in order, tips used), one quick check (a multiple-choice question), and *How sure are you?* for each "I can" statement (Not yet / Nearly / I can). |
| WB-A2 | **Every stage completed is recorded together with all answered questions** in the learner's progress. |
| WB-A3 | **Who sees it depends on how the learner joined:** school → teacher (class view, CAPS reference, *Needs a look · where to help*, A to Z list, *Download the class sheet*); club → coach (teams of two, *This session's build*, *Seen it roll straight at club*); family → parent (*What Zee built this week*, *What Zee said*, *Ask at home* question, *Yes, I saw it*). A learner in several groups is visible to each adult only for the builds that adult set, plus a parent for everything. |
| WB-A4 | **No ranking**: counts and lists only (*Build it done*, *Needs a look*), never scores or leader boards. Nicknames as today. |

## 7. Badges (changed)

The existing badge system stands: awarded automatically, nicknames, checks optional, no ranking. **New:** an "I can" statement about something physical (*I can make my car roll straight*) counts towards a badge only after an **adult taps Seen** (teacher, coach or parent) **or the learner adds a photo** through the submission kit (faces blurred). On-screen "I can" items need neither.

## 8. Create my own (new)

Boards *CreateIdea*, *CreatePlan*, *CreateBench*, *Notebook*.

| ID | Requirement |
|---|---|
| WB-C1 | **Idea**: start from a problem (Protect the rhinos, Save water, Help at home, Make it move) or **change a build you made**. Steps: Idea → Plan → Build it → Test → Share. |
| WB-C2 | **Plan**: *What problem, and for whom?*; **My sketch** = a photo of a paper sketch (paper and photo, no drawing tool), with *What it shows* in the learner's words; **Parts I think I need** as chips plus *Add a part*. |
| WB-C3 | **Free bench**: the same tap-to-place bench with no fixed steps: Parts and Machines tabs (lever, crank, gears, pulley…). Each step saved with an optional photo. The battery safety line always shows (*Batteries only, up to 6 V. No coin cells, never mains.*). |
| WB-C4 | **Engineer's notebook** with light structure: Problem; **Tests** (What I changed / Did it work? / Next); **Free notes**; **What I learned** (Say it / Write it). Earlier versions kept. |
| WB-C5 | **Voice to text on the phone**: *Say it* uses the phone's own speech-to-text; **the text syncs, the recording stays on the phone only** and is never uploaded. Children's natural voice is never stored on our side. Where the phone's speech-to-text would send audio to an outside service, *Say it* is hidden and the learner types instead. |
| WB-C6 | **Share as a build guide**: a parent approves, and a person reviews it before anyone else sees it. |

## 9. Drive it: every sensor simulated (new)

Board *DriveIt*.

| ID | Requirement |
|---|---|
| WB-S1 | **Every sensor in the catalogue** works in the simulator, grouped by how it is simulated: **floor sampling** (line sensors, colour, light on the floor); **one beam** for look-ahead sensors (ultrasonic, IR distance), drawn as a faint gold beam; **world events** (PIR motion, zones, sound, temperature or light set by the world or a nudge slider); **controllers** (buttons, accelerometer tilt, compass); **motors and servos**. |
| WB-S2 | **Sensors on my robot** card: each sensor, what it reads and *In the world*; a nudge slider for event sensors (*Motion (PIR) · nudge*). |
| WB-S3 | **Honest limits**: one line per build on where real sensors differ (*Real ultrasonic sensors misread soft cloth; sunlight confuses IR. Worth a real test.*). |
| WB-S4 | **Finishing on screen counts in full.** The *Test on your real robot* button adds a **Built for real** mark when done (an adult's Seen or a photo, §7); it is never required. |
| WB-S5 | Readout tiles: distance ahead, line under (L ● R ○), speed, motion seen. The plain-words log as Part B WB-19. |

## 10. Play together (new)

Boards *Session*, *SharedWorld*, *ParentApprove*.

| ID | Requirement |
|---|---|
| WB-P1 | **Each learner on their own phone** brings their own build into one shared world and drives it from their phone. Up to 4 robots. **A learner hosts**; there are no adult-run rooms and the adult's device is never the host. |
| WB-P2 | **Join code** (*RHINO 482*), valid 30 minutes. Learners in the **same class, club or family** join directly. |
| WB-P3 | **Outside the group**: the code may be shared, but the guest waits (*Waiting for parents*) until **both parents approve** (the host's and the guest's). A parent can choose *Allow this session*, *Always allow Sam* or *Decline*, can remove a guest or end the session at any time, and receives any report. Behind the `workbench_guests` legal switch (off until the lawyer signs off, lawyer review §3.26). |
| WB-P4 | **Robots talk by radio** in the world (the micro:bit radio model): a gold ring shows how far a signal reaches; robots act on messages (*Collar → ranger: rhino at the waterhole*). |
| WB-P5 | **Voice, parent-controlled**: **push to talk** (*Hold to talk*), **live only, never recorded**. Under 13s get **ready-made calls only by default** (Go!, Wait!, Help!, Nice one!) until a parent allows more. **Mute** and **Report** on every player. No chat, no photos. |
| WB-P6 | **Lawyer sign-off** before Play together's voice is switched on: behind the `workbench_voice` legal switch (off until the lawyer signs off, lawyer review §3.26). |

## 11. Public page (draft, not published)

Board *WorkbenchPublic* (desktop, 1280 px). Intended for robotsforall.org.za before sign-in, **held until Workbench launches** (banner *Draft · hold until Workbench launches*). **Not to be built or linked on the platform now; the owner will return to it (WB-PUB).**

Content as mocked up: **Hero** *Build it. Wire it. Code it. Drive it.*, *Start free*, *See how it works*, with the Sakha exploded-layer loop labelled by part and step, and the kraft *THE SAKHA KIT · Robots For All · in development* label; **One path** (the kit staircase with Mpho, and the four steps); **three cards** (No hardware, Create my own, Play together); **adults band** (teachers, coaches, parents, with the safety promises); **close** *Engineers start with cardboard.*

## 12. Data (changed)

`build.json` as Part B, plus:
- `kind`: `build_try` | `build_only` | `robot` | `ai`.
- `steps[].spots[]` cover **every** part (servos, sensors, batteries, boards).
- `stage_check` per stage: the quick-check question, its choices and answer, and the "I can" statements with a `physical: true|false` flag (§7).
- `sensors`: the build's sensors with their simulation group (§9) and the honest-limits line.
- `real_test`: what *Test on your real robot* checks.

New records (with the learner's existing progress, no new personal data): **stage records** (stage, answers, sure-ness, Seen or photo), **Create my own** projects and notebook text (no audio), **Play together** sessions (code, host, players, parent approvals; no voice or message content kept).

## 13. Rules (changed)

Part B §5 stands, plus:
- **Separate from the platform** until the owner decides: switch off on live, no menu or lesson links, `noindex`.
- **Children's voices are never recorded or stored by us.** Speech-to-text runs on the phone; live voice is push to talk and never recorded.
- **Real children are never shown**: mock-ups use made-up names and the line *Sample class, made-up names*.
- Brand: Robots For All and **Sakha** may appear; *brick-system compatible*, never LEGO; *micro:bit* as a word only; no prices, partner names or invented numbers.

## 14. Threat notes (changed)

Part B §6 stands, plus:
- **Play together** is the first live contact between learners: joins limited to known groups, with outsiders only after both parents approve, codes that expire, Mute, Report and parent removal, no chat or photos, and voice never recorded. Rate-limit code attempts, and let the host and parents end the session.
- **Notebook and shared build guides** are user content: reviewed by a person before anyone else sees them.

## 15. Acceptance criteria (added)

9. Machines and Try it: no control responds before a Predict choice (e2e).
10. `build_try`: Try it can't be opened before the last Build it step (e2e).
11. Each stage end saves a stage record with every answer; the matching adult view shows it (unit and e2e).
12. A physical "I can" counts towards a badge only after Seen or a photo (unit).
13. Create my own: a voice note produces text with no audio sent to the server (network test).
14. Every catalogue sensor gives a reading in a test world (unit per sensor group).
15. Play together: an outside guest can't join until both parents approve; voice is off for under 13s until a parent allows it (e2e).
16. A school-only learner can open Workbench and Create my own at home (e2e).

## 16. Slices (changed)

1. **WB-a**: frame and Build it, with every part spotted and the Built screen.
2. **WB-b**: Try it with the Predict lock (also in the Machines library).
3. **WB-c**: Wire it.
4. **WB-d**: Code it and Drive it, including every sensor group (§9).
5. **WB-f (new)**: the Workbench home (§5).
6. **WB-g (new)**: stage checks and adult views (§6), plus the badge Seen rule (§7).
7. **WB-h (new)**: Create my own and the notebook (§8).
8. **WB-i (new)**: Play together (§10); voice and outside guests behind their legal switches.
9. **WB-e** ⏸: the AI car, until AI Lab is switched on.
10. **WB-MENU** ⏸ owner decision: menu and lesson links.
11. **WB-PUB (new)** ⏸ owner: the public page (§11).

## 17. Open questions

1. ~~Look-left and look-right parts~~ answered (Part B §9). Still open: a *Works with Sakha* badge.
2. **Phase 2 cutout positions**: check the spot positions on the starter car with motors (*Car2*) against the real template (owner).
3. Whether a learner's group adults can see Create my own projects, or only what the learner shares (owner).

# Part B: v0.1 text (still stands unless Part A changes it)

## B1. Why

Our pieces exist but sit on separate pages: lessons with build steps, the electronics lab, the code editor, the simulator, robot profiles, submissions. **Workbench joins them into one path per robot**, phone first:

**Build it → Wire it → Code it → Drive it → Send to my car.**

Cardboard-only builds (Phase 1) use two steps: **Build it → Try it.** The AI car uses **Teach → Train → Drive it.**

It gives the platform one clear story to show (cardboard to code to a moving robot) and teaches the why at each step: why a bushing, why a motor driver, why a shared ground, why your program turned right.

## B2. Owner decisions (2026-12-30)

1. The name is **Workbench**; the steps are **Build it, Wire it, Code it, Drive it** (Phase 1: **Build it, Try it**).
2. **A plus, off by default:** its own site feature switch and module, `workbench`, **off on the live site**. On the drafts site it is on for the owner and team.
3. **Not in the menu** (bottom menu, Menu page, Lessons, lesson pages) until the owner decides (WB-MENU ⏸). It is reached only by its link, `/workbench/`, and by direct links to a build (`/workbench/<build>/`). `noindex` while off the menu.
4. **No 3D.** Our 2D robot world and line art; light on data and fine on cheap phones.
5. **First builds:** the starter car base, the obstacle rover, Mpho the open-back rhino robot, and the crank-powered waving rhino (Phase 1, Try it). The **AI car** is a later build (WB-e), and only once AI Lab is switched on.

## B3. The steps

### B3.1 Build it (WB-1 to WB-6)

| ID | Requirement |
|---|---|
| WB-1 | **Step cards.** The build is split into steps, one card each: step number (*Step 3 of 8*), a short title, the step's picture with the **new part highlighted in gold**, numbered callouts explained in the text (pictures carry no words, CLAUDE.md §6), the parts for this step, and *Done, next* / previous. A progress bar of steps at the top. |
| WB-2 | **Parts tray** from the lesson's `parts` list (catalogue ids), with counts that go down as parts are fitted and the lesson's cheap stand-ins shown (*No caps? Card circles work*). |
| WB-3 | **Tap to place, never drag.** Tap a part in the tray, then tap a glowing spot on the base. Only the spots for the chosen part glow. A wrong spot gives a hint that names what the spot is for, never a fail. Works by keyboard (spots are buttons). Matches Junior's tap-to-add. |
| WB-4 | **Order rules with reasons:** a part that needs another first says why (*Fit the straw bushing first, so the axle has something to turn in*). Each part fitted says what it does. |
| WB-5 | **Tools tab** (scissors, ruler, glue…): tapping a tool explains how to use it for this step; tools are never placed. Adult-help notes from the lesson's `safety` show on the step where they matter. |
| WB-6 | **Photo of my build** on any step uses the submission kit (faces blurred as today); optional. |

### B3.2 Try it (Phase 1 only; WB-7, WB-8)

| ID | Requirement |
|---|---|
| WB-7 | **Predict first:** the lesson's Predict question as 2–4 choices; the mechanism can't be moved until a choice is made. |
| WB-8 | **Move the mechanism:** a slider (and *Spin it for me*) turns the crank, gear or lever; the drawing moves; counters show what matters (crank turns and nods; input and output gear turns). After the first full cycle it says whether the prediction was right and why. A **Modify** card sends the learner back to the real build. Reduce motion jumps to the finished result. |

### B3.3 Wire it (WB-9 to WB-13)

| ID | Requirement |
|---|---|
| WB-9 | **Tap pin to pin:** tap a pin, then the pin it joins; a wire is drawn (red power, black ground, gold signal). Undo last wire. Every pin is a keyboard button with a spoken name (*micro:bit P0*). |
| WB-10 | **Checklist** grouped by part (*Motor*, *Sensor*), each line a wire in plain words (*micro:bit GND to driver GND (shared ground)*), ticked as it's made. |
| WB-11 | **Hints for the classic mistakes:** battery joined to itself (short circuit); battery into the micro:bit (4.5 V can damage it; it works on 3 V); motor straight on a micro:bit pin (too weak); motor straight on the battery (code can't stop it); sensor powered from the battery (power it from the micro:bit's 3V so its echo is safe); sensor wired to the driver. |
| WB-12 | **Test it** checks each part on its own (*The sensor works (34 cm ahead). The motor needs 2 more wires.*). |
| WB-13 | **Built on the electronics lab:** Wire it is a guided view over the lab's circuit model and its 6 V cap (`docs/specs/electronics-lab.md`), not a second engine; a *Open in the full lab* link opens the same circuit there. Batteries only, low voltage, never coin cells, never mains (CLAUDE.md §8). |

### B3.4 Code it (WB-14 to WB-16)

| ID | Requirement |
|---|---|
| WB-14 | **The existing code editor** opens with the build's starter program and robot profile; programs give orders (*drive forward*, *distance ahead*), never pin numbers (ADR-0008). Blocks and the Python view as today. |
| WB-15 | **New blocks:** *distance ahead (cm)*, *look left* and *look right* (a servo-mounted sensor turns, returns the distance), with MicroPython output and robot-profile mapping; the simulator implements them. |
| WB-16 | **Predict card** from the lesson before Run; *Drive it* and *Send to my car* (the existing WebUSB flashing) at the bottom. |

### B3.5 Drive it (WB-17 to WB-22)

| ID | Requirement |
|---|---|
| WB-17 | **Distance sensor in the simulator:** boxes in robot worlds are detected by the sensor's beam (shown faintly in gold); worlds can hold boxes as well as lines (`content/worlds` format, checked). The current `distance` reading (distance travelled) is kept under its own name. |
| WB-18 | **Live readouts** (2×2 tiles): distance ahead, speed, where the sensor is looking, line under the robot; they update only when they change. |
| WB-19 | **What my robot is doing:** a plain-words log beside the world (*Box ahead at 21 cm. Stopping.* / *Looking left: 30 cm. Right: 131 cm.* / *Turning right, more room there.*), written by the simulator from the program's calls and sensor readings, through i18n; the last 30 lines kept; the same idea as the lab's serial log. |
| WB-20 | **I drive / My code drives:** a drive pad (forward, back, left, right, stop) to drive the course by hand first, then a switch to let the program drive it. |
| WB-21 | **Follow camera:** a *Follow* chip keeps the robot centred and zoomed in the 2D world. |
| WB-22 | **Goal and challenge:** a world can set a goal (reach the zone, avoid every box, follow the line to the end); reaching it ticks the lesson's `program_checks` goal. |

### B3.6 The AI car (later, WB-23)

| ID | Requirement |
|---|---|
| WB-23 | **Teach → Train → Drive it** with AI Lab's movement trainer (four poses, 10 examples each, trained on the device, nothing leaves it); *AI thinks* and *How sure* tiles; blocks *when AI hears {move}*; on the real car, a hand-held micro:bit sends by radio. Behind the `ai_lab` switch as well as `workbench`; not built until AI Lab is switched on. |

## B4. Data: one file per build

`content/workbench/<build>/build.json`, checked at build (Zod), words in `content/i18n` as `wb_<build>_…`:

- `lesson`: the lesson id it belongs to (parts, safety notes, Predict question and pictures come from the lesson; no copies);
- `kind`: `cardboard` (Build it, Try it) | `robot` (all four steps) | `ai` (WB-23);
- `steps`: ordered; each with its picture (SVG without words, from the lesson's images or the revamp kit), the part ids fitted in it and their `spots` (x, y on the picture, the part id, `needs` another part first);
- `try` (cardboard): the mechanism (`crank` | `gear` | `lever` | `linkage`), its counters and the Predict question's answer;
- `wires` (robot): the parts on the board (a micro:bit, a driver, a motor, a battery box, sensors from `content/parts`), their pins and the wires the checklist needs, grouped;
- `robot`: the robot profile id; `program`: the starter program; `world`: the robot world.

A lesson links to its build with an optional front-matter field `workbench: <build>` (shown only when the switch is on and once the menu decision is made; until then no lesson shows the link). Teachers and content editors add builds without touching code; the back office review flow and the withdrawn list cover builds like worlds.

## B5. Rules

- **Switch and module** `workbench` (site feature switch, off on live; module in `packages/modules`); the server and the build both honour it; with it off, `/workbench/` shows the standard *not available* page on the live site.
- **Copy-the-kit rule** (`docs/design/revamp/README.md`): the revamp tokens, `BuildTicket`, `LineArt` with `apps/web/src/revamp/art`; no new colours or shapes; no angles, no orange; the gold line art for highlights.
- **Phone first** (360 px), CSP (no style attributes), i18n for every string, WCAG 2.2 AA (every spot and pin a button, live region for hints and results), reduce motion and lite mode, **offline after first visit** (builds, pictures and the simulator cached).
- **Data:** first screen of `/workbench/<build>/` under 60 KB; the simulator loads only on *Drive it*.
- **No personal data;** progress is kept with the learner's existing progress; photos only through the submission kit.
- **Safety:** every electrical build is battery-only and low voltage, checked by the lab's 6 V cap; safety notes from the lesson shown on their step.

## B6. Threat notes

No new accounts, payments or messaging. Photos reuse the submission kit (faces blurred). Builds are content, reviewed before publishing. The AI car keeps training data on the device (AI Lab rules).

## B7. Acceptance criteria

1. With `workbench` off on the live site, `/workbench/` shows *not available* and no menu, lesson or page links to it (tests).
2. On drafts, `/workbench/` lists the first builds; each opens on its first step (e2e at 360 px).
3. A part can only be placed on a spot for it, in its order; a wrong spot shows the hint (unit and e2e).
4. Wire it: each classic mistake shows its hint; *Test it* reports each part on its own (unit).
5. The obstacle rover's program avoids the boxes in its world in the simulator, and the log shows its decisions (e2e).
6. The crank rhino's Try it needs a prediction first and reports one nod per turn (e2e).
7. Keyboard only: a build can be completed without touch (e2e).
8. Offline: a visited build reopens with no connection (offline test).

## B8. Slices

1. **WB-a: the frame and Build it** (WB-1 to WB-6, §4 data, §5 switch): `/workbench/` and `/workbench/<build>/`, step cards, tap to place, tools; first build data for the starter car base and the crank rhino.
2. **WB-b: Try it** (WB-7, WB-8): the crank rhino's mechanism, counters and Predict.
3. **WB-c: Wire it** (WB-9 to WB-13): the guided view over the lab, checklist, hints, Test it; the starter car's and obstacle rover's wiring.
4. **WB-d: Code it and Drive it** (WB-14 to WB-22): the distance sensor and look blocks, readouts, the log, the drive pad, the follow camera, goals; the obstacle rover and Mpho the rhino robot end to end.
5. **WB-e: the AI car** (WB-23) ⏸ until AI Lab is switched on.
6. **WB-MENU** ⏸ owner decision: add Workbench to the menu and lesson pages.

## B9. Open questions

1. ~~Which servo and sensor parts go in the catalogue for *look left / look right*~~ Answered 2026-12-31 (`docs/parts-servos-sensors.md`): the RCWL-1601 3 V ultrasonic (`ultrasonic-3v`) on an SG90 micro servo (`micro-servo`) with a pan bracket, plus a `bump-switch`; added by CAT-a. The 5 V HC-SR04 is never used with the micro:bit.
2. Whether the Sakha kit's builds carry a *Works with Sakha* badge in Workbench (brand rule allows it).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-31 | §9.1 answered: look left and right parts (CAT-a) |
| 0.1 | 2026-12-30 | First version from the owner's brainstorm with mock-ups: Build it, Wire it, Code it, Drive it (Phase 1: Build it, Try it); a plus behind the `workbench` switch, off and out of the menu; first builds; AI car later |
| 0.3 | 2026-12-31 | The design chat's v0.2 (owner's design session) as Part A: nothing on the platform yet; 2D with bends; three lesson kinds; every part placed in Build it; Predict locks Machines and Try it; stage checks for teacher, coach or parent; Seen or photo for physical badges; Create my own and the notebook (voice to text on the phone, *Say it* hidden where audio would leave the phone); every sensor simulated plus a real test; Play together (learner hosts, both parents approve outsiders, push-to-talk voice; `workbench_guests` and `workbench_voice` legal switches); Workbench home and the learner's own Workbench; public page draft held (WB-PUB); mock-ups may be shown outside the team. v0.1 text kept as Part B |
