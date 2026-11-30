# Spec: Electronics — the parts that sense, think, move and power a robot

> **Version:** 0.7 · **Date:** 2026-11-29 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-29; build now)
> Depends on: Machines (`docs/specs/machines.md`, whose format and engine this reuses), lesson format (ADR-0004, CLAUDE.md §6), the on-screen micro:bit (ADR-0007), M5 records (progress), back-office content review (`docs/specs/back-office-more-content.md`), CAPS reference (`docs/specs/caps-reference.md`).
> Brainstorm: the owner's humanoid robot electronic architecture diagram (compute and control, communication network, sensor network, power distribution).

## 1. Purpose

Machines explains the mechanical parts inside a robot. Nothing yet explains the **electronic** parts: what a microcontroller is, how a sensor senses, why a motor needs a driver, where the power comes from. Phase 2 lessons start coding a micro:bit without first saying what a micro:bit *is*.

**Electronics** is a library of topics, one per electronic component or idea, built exactly like Machines. It adds two things Machines doesn't have:
- **Maps**: wordless drawings of a whole robot (or device) where learners tap a part to open its topic, so they see how the parts fit together as one system.
- **Microcontroller basics**: a lesson taught **before any coding lesson**.

**Owner decisions (2026-11-29)**
1. **Its own tab, "Electronics"**, reusing the Machines engine (same topic format, cards, strip, back office). Page heading: **Electronics library**.
2. **"Microcontroller basics" is a strong suggestion, not a lock.** Coding lessons show "Do Microcontroller basics first" until it's done; teachers see who has done it. Nothing is ever blocked.
3. **The body comparison is the way in.** Five families: 🧠 Brain, 👀 Senses, 💪 Muscles, 🔌 Nerves, 🔋 Power.
4. **Three maps:** a **robot body** (humanoid, from the owner's diagram), a **two-wheel car** (like our Phase 2 robot) and a **device with no motors** (a rhino tracker collar), each split into the same five families.

**Assumption challenged: why not just add an "Electronics" family to Machines?** Electronics needs its own way in (the body comparison and the maps) and its own safety rules (batteries, voltages). Sharing Machines' tab would hide both behind a filter. A separate tab costs almost nothing because the engine, schema and review flow are shared.

**Assumption challenged: why not lock coding lessons?** A lock fails teachers who taught the idea on paper, learners on a shared phone who aren't signed in, and anyone offline whose progress hasn't synced. A clear "do this first" note plus the teacher's class view gets the same result without stranding anyone.

## 2. Scope

**In scope**
- An **Electronics tab** at `/electronics/` with the five families and the three maps.
- **Topic pages** like Machines: how it works, a cheap version and the real part, try it, topic lessons, "Used in" (computed), CAPS links, safety.
- **Microcontroller topic** with a board comparison: micro:bit, Arduino Uno/Nano, ESP32, Raspberry Pi Pico; and why a Raspberry Pi is a computer, not a microcontroller.
- **Microcontroller basics** lesson (`p2-mcu-01`), first in Phase 2.
- **Maps**: three tap-to-explore SVG maps, offline, accessible.
- **"Parts in this robot"** in lessons shows electronic parts next to mechanical ones.
- **Back office**: topics and maps through the same review flow as Machines topics; withdrawal; translations.

**Starting set (topics)**

| Family | In the owner's diagram | Topics (id) |
|---|---|---|
| 🧠 **Brain** | Compute and control | `microcontroller`, `single-board-computer` |
| 👀 **Senses** | Sensor network | `button`, `light-sensor`, `temperature-sensor`, `distance-sensor` (ultrasonic), `motion-sensor` (accelerometer, compass, IMU), `encoder`, `touch-force-sensor`, `camera`, `microphone` |
| 💪 **Muscles** | Motor controllers and actuators | `dc-motor`, `motor-driver`, `servo`, `stepper`, `buzzer-speaker`, `speaker`, `led` |
| 🔌 **Nerves** | Communication network | `wires-connectors`, `talking-parts` (I2C, UART, CAN and EtherCAT explained simply as "how parts talk"), `radio-bluetooth`, `wifi-iot` |
| 🔋 **Power** | Power distribution | `battery-pack`, `voltage-current` (water pipes as the comparison), `switch-fuse`, `regulator`, `battery-safety` |

28 topics. The list is open and keeps growing, as in Machines.

**Out of scope (later)**
- A breadboard or circuit simulator (the project vision's "Digital Electronics Lab"): a spec of its own once this library exists.
- Soldering lessons.
- Kit store links on each topic (with the kit store).
- Junior picture versions (Junior already covers D.7, input → output, in its own lessons).

## 3. Users and journeys

**Ways in**
1. **Maps (explore):** a Grade 4 learner opens Electronics, picks the two-wheel car, taps its wheels' motors and sees "💪 Muscles: DC motor". The card opens; "More about DC motors" goes to the topic.
2. **Families (browse):** a teacher opens Electronics → 👀 Senses to plan a sensors term and sees each sensor's topic lessons and, under "Used in", every lesson that uses it.
3. **Inside a lesson:** "Parts in this robot: Crank · Bushing · **micro:bit · DC motor · Battery pack**". Tapping a part opens its card, as now.

**Microcontroller basics first**
- A learner opens `p2-display-01` (first coding lesson today) without having done Microcontroller basics. A note at the top: "Do Microcontroller basics first" with a link. They can carry on.
- A teacher's class view (M5) shows a column "Microcontroller basics" with who has finished it.
- A teacher who taught it on paper marks it done for the class (an M5 teacher record), and the note goes away for those learners.

**Offline**
- A learner who saved the car map at school taps parts at home with no data; every card opens.

## 4. Functional requirements

| ID | Requirement |
|---|---|
| EL-1 | An **Electronics** tab in the main navigation opens `/electronics/`: the three maps at the top, then topics grouped by the five families, each with its emoji and a colour. Filters by grade and language as in Machines. |
| EL-2 | Topic pages at `/electronics/<id>/` with the same sections and order as Machines FR-2, plus a **safety box** at the top of every 🔋 Power topic and every topic whose real part runs from a battery. |
| EL-3 | Topics are content in `content/electronics/<id>/` (§6). Editors add one without touching code. |
| EL-4 | Lessons list the electronic parts they use in a new front-matter field `electronics: [ids]` (a fact: `translated_from` ignores it, like `machines`). The build fails on an unknown id; a withdrawn topic leaves the strips. |
| EL-5 | **"Parts in this robot"** shows mechanical parts first, then electronic ones, each with its family emoji, in one strip with the same card dialog. |
| EL-6 | **Maps:** each map is `content/electronics/maps/<id>/map.svg` (no words) with `map.json` listing its hotspots: a numbered callout, the family, the topic id and alt text. Tapping a hotspot opens that topic's card. The map also works as a list: a numbered list of the parts under the picture, by family, for keyboard and screen readers. |
| EL-7 | **The three maps** (§5): robot body, two-wheel car, rhino tracker collar (no motors). Each shows all five families. |
| EL-8 | **Microcontroller topic:** a board comparison (name, what it's good for, wireless, power needs, rough price in rand, which of our lessons use it) for micro:bit, Arduino Uno/Nano, ESP32 and Raspberry Pi Pico, and a "computer or microcontroller?" box comparing a Raspberry Pi. Prices are labelled "rough, 2026" and kept in front matter so one edit updates them. |
| EL-9 | **Microcontroller basics** (`p2-mcu-01`) is an ordinary Phase 2 lesson (§7), with an answer sheet, review and build test. `p2-display-01` lists it as a prerequisite. |
| EL-10 | **"Do Microcontroller basics first":** every lesson with `hardware` other than `none`, or with a `starter_program`, except `p2-mcu-01` itself, shows the note until the learner has finished `p2-mcu-01` (M5 record, or on this device when not signed in) or their teacher has marked it done for the class. The note never blocks the lesson. |
| EL-11 | **Teacher view:** the class progress view shows Microcontroller basics as its own column, and a teacher can mark it done for the whole class or chosen learners ("taught on paper"). |
| EL-12 | **Offline:** topic pages, maps and cards are saved like Machines (FR-9 there). |
| EL-13 | **Translations** as Machines FR-10, covering map alt text and hotspot labels. |
| EL-14 | **Pictures carry no words**, except markings printed on real parts (pin names, voltages, `+` and `−`), as for lessons. |
| EL-15 | **Back office:** topics and maps are content kinds in the review flow (draft → in review → published, `reviewed_by` required); `content/site/withdrawn.json` gains `electronics`. The reviewer's checklist adds **"electrical safety: battery only, 3–6 V, no coin or button cells, no mains"**. |
| EL-16 | **CAPS:** topics and the lesson carry CAPS codes from `content/caps/` (CAPS reference spec), checked per grade. |

## 5. The three maps

Every map uses the same five families and colours, so a learner who has explored one recognises the others.

| | 🧠 Brain | 👀 Senses | 💪 Muscles | 🔌 Nerves | 🔋 Power |
|---|---|---|---|---|---|
| **Robot body** (humanoid, from the owner's diagram) | main computer in the chest, microcontrollers in each limb | cameras (eyes), microphone (ears), touch and force (hands, feet), motion sensor (balance), encoders (joints) | motors and motor drivers in every joint, speaker | wires and the network linking every joint (CAN and EtherCAT, simply as "the robot's nerves") | battery pack, switch and fuse, regulators sharing power out |
| **Two-wheel car** (our Phase 2 robot) | micro:bit | distance sensor, light sensors (line following), button, motion sensor | two DC motors, motor driver, LEDs, buzzer | wires and connectors | battery pack (AA), switch |
| **Rhino tracker collar** (no motors) | micro:bit | temperature sensor, motion sensor (is the rhino moving?), light sensor | LED, buzzer | radio to the ranger's micro:bit | battery pack, switch |

The collar shows that a robot system doesn't need motors: it senses, decides and signals. It also links to the rhino theme learners already know from Phase 1. (Owner can swap it for another no-motor device later; maps are content.)

## 6. Technical architecture

**From history (owner, 2026-11-29):** every topic (and, in Electronics, every map) has `history`, one brief fact from history with a year where there is one, at most 25 words. It shows in a "From history" box on the topic page and its card (under each map). The build fails without it; translations carry it too; reviewers tick "history fact checked" (migration 0036). Lessons have the same field (CLAUDE.md §6).

**Shared engine.** Machines' schema, loader, pages, strip and back-office code become generic over a **content kind** (`machines` or `electronics`), each with its own families, folder, route and withdrawn key. No copy of the code: one engine, two kinds.

**Topic front matter** as Machines §6, with:
```yaml
family: brain            # brain | senses | muscles | nerves | power
safety:
  adult_help: false
  notes: [...]           # every topic: at least one; Power topics: battery rules
voltage: "3 V (2 × AA)"  # optional; shown in the safety box; the build fails above 6 V
boards:                  # microcontroller topic only (EL-8)
  - { id: microbit, wireless: [radio, bluetooth], power: "3 V (2 × AA) or USB", price_zar: "300–450", lessons: [p2-mcu-01] }
caps: [RS.4.1]
```
The body holds `## How it works` then `## Try it`.

**Maps:** `content/electronics/maps/<id>/map.svg` + `map.json`:
```json
{ "id": "two-wheel-car", "alt": "...", "status": "draft", "hotspots": [
  { "n": 1, "family": "brain", "topic": "microcontroller", "x": 120, "y": 80, "r": 24, "alt": "..." }
] }
```
The map is put inline in the page; hotspots are links (no JS needed) that the card dialog takes over when JS runs. Build checks: topics exist, every family appears, callout numbers are unique and match the SVG, no words in the SVG.

**Lessons:** optional `electronics: [ids]`; `FACT_LINES` in `packages/settings/src/translation.ts` also strips `electronics:` lines.

**Microcontroller basics note (EL-10):** computed on the lesson page from the lesson's `hardware` and `starter_program`; reading the learner's records (M5, offline-first) or a small device flag. No new personal data.

**Size:** library page under 60 KB compressed excluding pictures; each map SVG under 30 KB; the strip and dialog add no new JavaScript beyond Machines'.

**ADR:** none expected; the engine generalisation is recorded in the PR and the Machines spec.

## 7. Microcontroller basics (`p2-mcu-01`)

- **Grades:** 4–6 (also suits adult beginners). **Duration:** 45 minutes. **Cost:** R0 (on-screen micro:bit; a real one optional).
- **CAPS:** RS.4.1 (microcontrollers; input, process, output; block programming interface; LED and buzzer output).
- **Electronics:** `microcontroller`, `button`, `led`, `buzzer-speaker`, `battery-pack`.
- **Outcomes:** say what a microcontroller is (a tiny computer on one chip that does one job over and over); sort parts into input, process and output; make a button press give a different output.
- **Steps (PRIMM):**
  - **Predict:** "What happens inside a robot when you press its button?" Learners draw an arrow from the button to what they think happens.
  - **Run:** open the starter program on the on-screen micro:bit; press A; the display shows a heart and the buzzer beeps.
  - **Investigate:** sort picture cards (button, light sensor, micro:bit, LED, buzzer, motor) into **input → process → output**; find each on the two-wheel car map.
  - **Modify:** change what button A shows; make button B do something else.
  - **Make:** draw your own robot's "brain map": its senses going in and its muscles coming out, with the micro:bit in the middle.
- **Assessment (I can…):** say what a microcontroller does; name an input and an output on the micro:bit; change what happens when I press a button.
- **Safety:** power a real micro:bit only from USB or its own 2 × AA pack; never coin or button cells.
- **Answer sheet** as for every lesson; **build test** is a run-through with a class (test plan).

## 8. Security, privacy and child safety

- **No new personal data.** The "done" flag for Microcontroller basics uses existing M5 records or a device flag; the teacher's "taught on paper" mark is an M5 teacher record.
- **Electrical safety** (CLAUDE.md §8): every topic and map shows battery-only, low-voltage parts (3–6 V). Never mains, never coin or button cells. **LiPo** batteries appear only in the `battery-safety` topic, as Senior Phase content with an adult present, and never in a stand-in or lesson parts list below Grade 7. The build fails on a `voltage` above 6 V.
- Topics that mention mains-powered things (Raspberry Pi chargers, Wi-Fi routers) say "an adult plugs it in".
- **AI-drafted topics and maps** are published only after review.
- **Threat notes:** content-only feature (plus a read of existing progress records); risks are unsafe or wrong content (review, withdrawal, the voltage check) and stale prices (labelled rough, kept in one place).

## 9. Acceptance criteria

- [ ] The Electronics tab lists the three maps and five families on a 360 px phone (e2e, accessibility check).
- [ ] Tapping a map hotspot opens its card; the numbered list works with keyboard and screen reader (e2e).
- [ ] A lesson's strip shows mechanical then electronic parts (e2e).
- [ ] A coding lesson shows "Do Microcontroller basics first" until `p2-mcu-01` is finished or marked done by the teacher, and never blocks (unit and e2e).
- [ ] The build fails on an unknown electronics id, a map hotspot to a missing topic, a missing family on a map, and a `voltage` above 6 V (unit tests).
- [ ] Maps and cards work offline (e2e offline).
- [ ] Size budgets in §6 hold (CI).
- [ ] People checks (test plan): topics and maps reviewed, electrical safety checked, `p2-mcu-01` run with a class.

## 10. Work plan

One PR per step; ⏸ marks a stop for review.

1. **E-1: Microcontroller basics** (built 2026-11-29). `p2-mcu-01` with its starter program, answer sheet and CAPS link; `p2-display-01` lists it as a prerequisite; the "Do Microcontroller basics first" note (EL-10) for signed-out learners (device flag). Lesson marked `in_review`; build test in the test plan.
   - Built: the note is hidden in the HTML and shown by a small script unless this device has the flag `rfa-mcu-basics-done`, set by **I've finished Microcontroller basics** on `p2-mcu-01`; without JavaScript no note shows. The lesson's `electronics` list waits for the field (E-2), and its Investigate step uses picture cards on paper until the two-wheel car map exists (E-3 adds "find each on the map"). CAPS RS.4.1 is in `syllabus_links` (the `caps` field checks Foundation Phase codes only).
2. **E-2: Shared engine and the Electronics tab** (built 2026-11-29). Generalise the Machines engine over content kinds; `/electronics/`; five families; the `electronics` lesson field and strip; topics `microcontroller` (with the board comparison), `button`, `led`, `buzzer-speaker`, `battery-pack`; tag `p2-mcu-01` and the Phase 2 lessons that use them. Machines pages unchanged (their tests still pass).
   - Built: `apps/web/src/topics/` (schema, loader, translations, words), `TopicLibrary.astro`, `TopicPage.astro` and `PartsStrip.astro`, generic over `machines` and `electronics`; `/electronics/` in the main menu and the offline shell; the five topics (`in_review`, wordless pictures); `voltage` (build fails above 6 V; Power topics must give one) and `boards` (EL-8, with the "Computer or microcontroller?" box in the body); the safety box first on Power and battery topics (EL-2). Tagged `p2-mcu-01`, `p2-display-01`, `p2-button-01`, `p2-radio-01` and `p2-robot-01`. The 🔌 Nerves family shows once its topics arrive (E-5). Withdrawal of Electronics topics comes with the back office (E-4); the translations collection and checks already work. `caps` codes are checked for their form (`RS.4.1`) until the CAPS reference data exists.
3. **E-3: Maps** (built 2026-11-29). Map format and checks; the three maps of §5 with wordless SVGs; tap-to-card and the numbered list.
   - Built: `content/electronics/maps/<id>/map.json` + `map.svg`, checked at build (`apps/web/src/electronics/maps.ts`): callouts in the picture match the list, all five families, topics exist, no words, under 30 KB. **Placeholders** (owner, 2026-11-29): a part whose topic isn't written yet has `topic: null` and `planned: <id>`; it shows its number and family, "card coming soon", and no link. The build fails once a planned topic exists (set `topic`), and a map with placeholders can't be published. The maps sit at the top of `/electronics/` (the first one open; each title shows ▸ or ▾ and each open map ends with **Close this map**, owner 2026-11-29); a layer of links over the picture and the numbered list both open the same cards as lessons (`TopicCards.astro`, shared with the strip). Map words are English from `map.json` until map translations come with E-4.
4. **E-4: Back office** (built 2026-11-29). Topics and maps in the review flow, withdrawal, translations, the electrical-safety checklist item.
   - Built: migration 0034 (content types `electronics` and `electronics_map`, their checklists with **electrical safety**, no build test, not your own); Content → Electronics in the back office (topics and maps, the map page warns about placeholders); `withdrawn.json` takes `electronics` and `electronics_map`, and the site leaves withdrawn ones out; the merge check accepts a status-only change to a topic or `map.json`. **Map translations**: `maps/<id>/map.<lang>.json` with the title, alt text and each part's words in order, `translated_from` from `npm run translation-hash -- <map id>` (words and picture; status and positions don't count); topic translations already worked (E-2). Translations are reviewed on GitHub for now, as Machines topic translations are.
5. **E-5: Starting set** (built 2026-11-29). The rest of the §2 topics, AI-drafted, `in_review`, wordless pictures; tag every Phase 2 and Phase 3 lesson with `electronics`.
   - Built (2026-11-29): the 21 topics left in the §2 table (the table lists 26 in all; "28" above and "23" in the queue were counts from an earlier list), `in_review`, AI-drafted, wordless pictures. LiPo appears only in `battery-safety` (Grades 7–9, adult present). Every map part now links to its topic, so the maps have no placeholders. **Speaker** became its own topic (owner, 2026-11-29: the robot body's speaker shouldn't open the buzzer card), so there are 27 topics in all. Tagged every Phase 2 and 3 lesson with the parts it uses.
6. **E-6: Teacher view** (built 2026-11-29). The Microcontroller basics column and "taught on paper" mark in M5 class progress (EL-10, EL-11, signed-in learners).
   - Built: migration 0035, `taught_on_paper` (class, learner, lesson; only `p2-mcu-01`), read by the learner, their guardians and the class's teachers with the learner's record consent. `mark_taught_on_paper` (chosen learners, or the whole class as it is now: learners who join later aren't marked), `unmark_taught_on_paper`, and `my_basics_done` for the signed-in learner (a mark, or a recorded sheet with every "I can" a Yes and built and working, not revoked). The class's Progress shows a **Microcontroller basics** list: done on the answer sheet ✓, taught on paper 📄 (with Take back), or not yet (tick to choose). On lesson pages, a learner signed in on that tab loses the note when the database says it's done, and the device remembers it. No new personal data and no free text.
7. ⏸ **Owner review** of the Electronics content.

## 11. AI · 12. Revenue · 13. Risks · 14. Owner actions

**AI**
- The back office drafts topics, maps' hotspot text and the lesson; all reviewed.
- The M6 helper answers "what's a motor driver?" from the topic text (consistent and cheap).

**Revenue**
- Each topic's real part becomes a kit store item later; the car map doubles as the kit list for the Phase 2 robot.

**Risks**
- **Depth:** I2C, CAN and EtherCAT are hard for Grade 4. Mitigation: one `talking-parts` topic with a plain comparison (passing notes in class) and depth only in Senior-Phase sections.
- **Safety:** batteries can be misused. Mitigation: voltage check in the build, safety box, reviewer checklist item, LiPo only in Senior content.
- **Prices go stale.** Mitigation: rough ranges in one place, dated.
- **Engine change breaks Machines.** Mitigation: E-2 keeps every Machines test passing.

**Owner actions**
- Review `p2-mcu-01` and the first five topics after E-2; the maps after E-3.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version from the owner's brainstorm: own tab on the Machines engine, five body families, three maps (robot body, two-wheel car, rhino collar with no motors), Microcontroller basics as a strong suggestion before coding; approved |
| 0.7 | 2026-11-29 | E-6 built: "taught on paper" (migration 0035), the Microcontroller basics list in class Progress, the note for signed-in learners |
| 0.6 | 2026-11-29 | E-5 built: 22 more topics (27 in all, with Speaker on its own), map parts linked, Phase 2 and 3 lessons tagged |
| 0.5 | 2026-11-29 | E-4 built: back-office review and withdrawal of topics and maps (migration 0034), map translations. Buzzer and speaker card now covers speakers and talking (owner) |
| 0.4 | 2026-11-29 | E-3 built: the three maps, with placeholders for parts whose topics come in E-5 (owner decision) |
| 0.3 | 2026-11-29 | E-2 built: the shared topic engine, `/electronics/`, five topics, the combined strip |
| 0.2 | 2026-11-29 | E-1 built: `p2-mcu-01` (in review), the "Do Microcontroller basics first" note with a device flag |
