# Spec: Machines — how each part works, one library used everywhere

> **Version:** 0.27 · **Date:** 2026-12-16 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-28; build now)
> Depends on: lesson format (ADR-0004, CLAUDE.md §6), offline service worker (`apps/web/src/sw/`), back-office content review (`docs/specs/back-office-more-content.md`), lesson translations (§2.7 there). Brainstorm: build-plan board, "Mechanical parts: brainstorm" and "Three ways in, one set of Machines topic pages".

## 1. Purpose

Lessons teach a robot; they don't stop to explain each part inside it. A learner building the waving rhino uses a crank, a bushing and a collar, but nowhere explains what a bushing is for, and the next lesson that uses one would have to explain it again.

**Machines** is a library of **topics**, one per part or mechanism (gears, levers, cranks, bushings, springs…). Each topic explains how the part works, shows a free or cheap stand-in next to the real part, and has its own short lessons. Every lesson links to the topics it uses.

**Owner decisions (2026-11-28)**
1. Each part or mechanism is **a topic of its own, with its own lessons**. The list of topics is open and keeps growing.
2. **One library, used everywhere**: each topic is written once and appears in three places (§3).
3. The tab is called **Machines**; its page heading is **Machine library**.
4. **Build now**, alongside Junior (owner, 2026-11-28: "Go ahead").

**Assumption challenged: why not explain each part inside the lessons?** The same bushing would be written up in many lessons, drift apart, and be translated many times. A teacher looking for "springs" wouldn't know which phase to open. One topic page, linked from every lesson, is cheaper to write, review and translate, and a fix reaches every lesson at once.

## 2. Scope

**In scope**
- A **Machines tab** with the Machine library: topics grouped by family.
- **Topic pages**: how it works, stand-in and real part, a test to try, topic lessons, "Used in" (computed), CAPS links.
- **Topic lessons**: ordinary lessons (same format, PRIMM, answer sheets, review and build test) that belong to a topic.
- A **"Parts in this robot" strip** in every lesson that lists the topics it uses, each opening a **short card** without leaving the lesson.
- **Offline**: a saved lesson saves the cards of its parts.
- **Back office**: add and edit topics through the same review flow as lessons.
- **Starting set**:
  - **Gears:** gear train with an idler, rack and pinion, internal (ring) gear.
  - **Parts from the brainstorm:** bushing, thrust washer, threaded fastener, pin and key, collar, spring, damper, flywheel.
  - **Other families:** levers and linkages, cams and cranks, pulleys and belts, wheels, axles and bearings.

**Out of scope (later)**
- **Electronic parts** (LEDs, sensors, motors, the micro:bit): a tab of their own on the same engine, spec `docs/specs/electronics.md`.
- **Junior picture versions** of the simplest topics.
- **Kit store links** on each topic: these come with the kit store.
- **3D models and animations.** Pictures are SVG first; a small animation is allowed only if it fits the size budget (§5).

## 3. Users and journeys

**Three ways in, one set of topic pages**
1. **Machines tab** (browse): a learner opens Machines → Gears → "Gear train with an idler", reads how it works, and does the topic lesson.
2. **Lessons tab** (as now): a teacher opens the lesson "Crank-powered waving rhino". Lessons stay organised by phase and grade.
3. **Inside a lesson**: near the top, "Parts in this robot: **Crank · Bushing · Collar**". Tapping **Bushing** opens a short card (picture, two or three sentences, the stand-in) over the lesson, with "More about bushings" linking to the full topic.

**More journeys**
- **Teacher planning a term:** opens Machines → Levers to see the topic lessons and, under "Used in", every project that uses levers, with grades. Picks a topic lesson for week 1 and a project for week 2.
- **Learner offline:** saved the rhino lesson at school; at home with no data, taps **Crank** and the card still opens.
- **Content editor:** adds a topic "Ratchet" in the back office (words, stand-in, picture), sends it for review, then tags two existing lessons with it. Both lessons show the new part in their strip after publishing.

## 4. Functional requirements

| ID | Requirement |
|---|---|
| FR-1 | A **Machines** tab in the main navigation opens the Machine library at `/machines/`, with topics grouped by family. Filters by grade and language come with step 2. |
| FR-2 | Each topic has a page at `/machines/<id>/` with, in order: its picture and card, "good to know first", safety, stand-ins and the real part, how it works, try it (a quick test), topic lessons, "Used in", related topics, syllabus links. |
| FR-3 | Each topic has a **card**: one picture and at most 40 words, shown inside lessons. |
| FR-4 | Topics are content, not code: one folder per topic in `content/machines/` (§6). Editors add a topic without touching code. |
| FR-5 | A lesson lists the topics it uses in a new front-matter field `machines: [ids]`. The build fails if an id doesn't exist. A withdrawn topic is left out of the lessons' strips on the live site, so withdrawing a topic never needs its lessons changed. |
| FR-6 | A lesson shows a **"Parts in this robot"** strip when `machines` is not empty. Tapping a part opens its card in a dialog that works with keyboard and screen reader and closes back to the same place. |
| FR-7 | A topic lists its own **topic lessons** in order (`lessons: [ids]`). "Used in" is computed: every published lesson whose `machines` includes the topic, grouped by phase. |
| FR-8 | A lesson or topic can **suggest** a topic to do first (`learn_first`). The app shows "Good to know first: Bushing" and never blocks the lesson. |
| FR-9 | **Offline**: when a lesson is saved for offline use, the cards for its parts are saved with it; a visited topic page works offline like a lesson. |
| FR-10 | **Translations** work as for lessons: `index.<lang>.md` holds the translated words only, with `translated_from`. The card falls back to English with a "Not yet in your language" note. |
| FR-11 | **Pictures carry no words** (as in lessons): numbered callouts explained in the text. Every picture has alt text. Right under the picture, *In the picture:* shows the alt text with each callout number as a round mark, so the numbers are explained without scrolling (owner report, 2026-12-16; every Machines, Electronics and Cyber topic). |
| FR-12 | **Back office**: topics go through the same draft → in review → published flow as lessons, with `reviewed_by` required, and can be withdrawn. |
| FR-13 | The project library can filter lessons by machine (replacing the free-text `mechanism` filter over time, §6). |

## 5. Non-functional requirements

- **Size:**
  - The library page is under 60 KB compressed, excluding pictures.
  - A card adds under 8 KB to a lesson.
  - The strip and dialog add under 5 KB of JavaScript (one small Svelte island, or plain `<dialog>` with no JS where possible).
- **360 px phone:** the strip scrolls sideways; touch targets are at least 48 × 48 px.
- **WCAG 2.2 AA:** contrast, alt text, keyboard; the dialog traps and returns focus.
- **Languages:** no hard-coded strings; topic words through translations, interface words through Paraglide keys.
- **Offline:** as FR-9, with an e2e offline test.

## 6. Technical architecture

**From history (owner, 2026-11-29):** every topic (and, in Electronics, every map) has `history`, one brief fact from history with a year where there is one, at most 25 words. It shows in a "From history" box on the topic page and its card (under each map). The build fails without it; translations carry it too; reviewers tick "history fact checked" (migration 0036). Lessons have the same field (CLAUDE.md §6).

**Shared engine (2026-11-29, electronics spec E-2):** the schema, loader, translations, library page, topic page and "Parts in this robot" strip live in `apps/web/src/topics/` and `components/Topic*.astro`, `PartsStrip.astro`, generic over a content kind (`machines`, `electronics`). `apps/web/src/machines/` keeps its names as thin wrappers; the Machines pages, words and tests are unchanged.

**Content**: `content/machines/<id>/index.md`, Zod-validated like lessons:
```yaml
id: bushing
title: Bushing
family: wheels-bearings   # gears | levers | linkages | cams-cranks | pulleys | wheels-bearings | springs-dampers | fasteners
grades: [4, 5, 6]
card: A sleeve the axle spins in, so it turns smoothly and the hole doesn't wear.   # ≤ 40 words
stand_ins:                # free or cheap things that work
  - { item: drinking straw, note: cut 2 cm, slide on the skewer }
real_part: bronze or plastic bushing
lessons: [p1-bushing-01]  # topic lessons, in order (ordinary lessons)
learn_first: []           # topic ids, suggestions only
related: [thrust-washer, collar]
syllabus_links: [...]     # as lessons
safety: { adult_help: false, notes: [...] }
picture_alt: A skewer axle in a straw bushing in a card frame   # picture.svg in the folder, no words
status: draft             # draft | in_review | published
ai_generated: true
reviewed_by: null
```
The body holds `## How it works` then `## Try it`; stand-ins and the real part come from the front matter. The picture is `picture.svg` in the topic folder, put inline in the page (no extra request; works offline).

**Lessons** gain one optional field, `machines: [ids]`. It is a fact, not words: `translated_from` ignores the line, so tagging a lesson doesn't stale its translations. The existing `mechanism` field stays for now. A one-off mapping fills `machines` for the 22 current lessons (crank → `crank`, gear → `gear-train`, and so on). Retiring `mechanism` is a later decision.

**Pages**:
- `apps/web/src/pages/machines/index.astro` and `[id].astro`, static, zero JS.
- The lesson page gets the strip; cards are rendered into the page as `<dialog>` elements, so they need no extra request and work offline with the lesson.

**Build checks**:
- ids exist and aren't withdrawn;
- topic lessons exist;
- no `learn_first` loops;
- card word count;
- pictures without words.

**Back office**: topics are a new content kind in the existing review flow (pull requests through the GitHub App). `content/site/withdrawn.json` gains `machines`.

**ADR**: none expected. It's the lesson format applied to a second content kind.

## 7. Security, privacy and child safety

- **No new personal data.** Topic pages are public and static. Topic lesson progress uses the existing M5 records.
- **Safety:** every topic carries safety notes. Stand-ins follow the lesson rules: never coin or button cells, never mains; adult help for craft knives, skewer points and hot glue. Damper topics say "syringes without needles".
- **AI-drafted topics** are published only after human review (CLAUDE.md §8).
- **Threat notes:** content-only feature; the risks are wrong or unsafe content (handled by review and withdrawal) and broken links (handled by build checks).

## 8. Acceptance criteria

- [ ] The Machines tab lists topics by family on a 360 px phone (e2e, accessibility check).
- [ ] A topic page shows its sections, topic lessons and a computed "Used in" (unit test on the computation, e2e on the page).
- [ ] A lesson shows "Parts in this robot"; tapping a part opens its card, Escape closes it and focus returns (e2e).
- [ ] Saved offline, a lesson's part cards open with no network (e2e offline).
- [ ] The build fails on an unknown machine id, a missing topic lesson, a `learn_first` loop and a card over 40 words (unit tests).
- [ ] Size budgets in §5 hold (CI).
- [ ] Topic text and pictures reviewed by a person; stand-ins build-tested (test plan, people check).

## 9. Work plan

Owner, 2026-11-28: build now. One PR per step; ⏸ marks a stop for review.

1. *(built 2026-11-28)* **Format and pages:**
   - topic schema and build checks (`apps/web/src/machines/`): ids, folder names, body sections, picture present and without words, links to topics and lessons, no `learn_first` circles, cards of at most 40 words;
   - `/machines/` (in the main menu and kept offline like Lessons) and `/machines/<id>/`;
   - three topics as examples: gear train (with an idler), crank, bushing; `p1-crank-01` and `p1-gear-01` list the topics they use, so "Used in" works already;
   - unit, e2e (360 px, offline) and accessibility tests; a 60 KB size budget for the library page.
2. *(built 2026-11-28)* **Inside lessons:**
   - the "Parts in this robot" strip near the top of each lesson (`MachinesStrip.astro`): each part opens its card in a `<dialog>` (Escape and Close shut it, focus returns to the part; without JavaScript the part is a link to the topic). Cards are part of the lesson page, so "Download for offline" saves them;
   - mapping: lessons tag the three example topics where they use them (`p1-crank-01`, `p1-gear-01`, `p1-cam-01`, `p1-wheel-01`, `p1-linkage-02`); the other lessons get tags as their topics arrive in step 4;
   - filters: grade on the Machine library; "Part" on the lessons list (`?machine=`).
3. *(built 2026-11-28)* **Back office:**
   - **Content → Machines** in the back office lists every topic (family, status, reviewer, change waiting); each topic's page shows its picture and card and offers the decisions. Sent for review → approved (publishes, `reviewed_by` set) or changes asked for; unpublish. A topic has **no build test**: its stand-ins are build-tested through the test plan (B61) and its topic lessons. The reviewer ticks seven items: explains it right, safety, stand-ins, picture without words, grades and plain words, CAPS links, read every section. Database: migration `0030_machine_reviews.sql` (content type `machine`, "not your own" as for lessons). The merge check accepts a pull request that changes only a topic's status lines.
   - **Withdrawal:** `content/site/withdrawn.json` takes `machine` items; the Withdrawn page lists published topics. A withdrawn topic leaves the Machine library, its page and every lesson's strip on the live site (FR-5); the drafts preview keeps it, marked.
   - **Translations** (FR-10): `content/machines/<id>/index.<lang>.md` holds `title`, `card`, `picture_alt`, `stand_ins` (item and note), `real_part`, `safety_notes`, the body with the same `##` sections, and `status`, `ai_generated`, `reviewed_by`, `translated_from`. `npm run translation-hash -- <topic id>` covers `index.md` and `picture.svg`, so new callouts mark translations "needs updating". The library, topic pages and lesson cards show the translation where one may be shown, else English with "Not yet in your language". The build fails on a translation whose stand-ins, notes, safety notes or sections don't line up with English. One draft example: `bushing` in isiZulu.
   - Found on the way: an unquoted comma in a stand-in's note lost words silently (`note: about 2 cm, slid onto the skewer`); stand-ins are now checked strictly, so the build fails instead.
   - Not yet: reviewing topic **translations** in the back office (Languages screen) and their coverage flags. They are drafts until then; a follow-up when the first topic translations are ready for review.
4. *(built 2026-11-28, in review)* **Starting set:**
   - the rest of the topics in §2, AI-drafted and marked `in_review`, each with a `picture.svg` without words (numbered callouts only): **gears** rack and pinion, ring gear; **levers** lever; **linkages** linkage; **cams and cranks** cam; **pulleys** pulleys and belts; **wheels, axles and bearings** wheel and axle, bearing, thrust washer, collar; **springs and dampers** spring, damper, flywheel; **fasteners** threaded fastener, pin and key. With the three examples, 18 topics;
   - one topic lesson each for the three gear topics, with cutout templates: `p1-idler-01` Idler gears: same way round (Gear train), `p1-rack-01` Rack and pinion slider, `p1-ringgear-01` Ring gear: rolling inside (two sheets: parts and base). The template package gains `rack()` and `ringGear()` parts, sized to mesh with the 9 mm pitch card gears;
   - the lessons are tagged with the topics they use (`machines`), so "Parts in this robot" and "Used in" fill in: levers, linkages, the cam, crank, pulley and wheel lessons, and the Phase 2 robots on wheels (`p2-art-01` also uses a collar).

   ⏸ The owner reviews the content. Build tests are in `docs/test-plan.md` (B61 and the lesson table).

## 10. AI · 11. Revenue · 12. Risks · 13. Owner actions

**10. AI**
- The back office drafts topics, cards, stand-ins and topic lessons; all are reviewed before publishing.
- The M6 helper can answer "what does a bushing do?" from the topic text. That keeps answers consistent and cheap (the text is already written).

**11. Revenue**
- Each topic's real part becomes a kit store item later; the library doubles as the kit list.
- Core learning stays free.

**12. Risks**
- **Volume:** many topics to write and review. Mitigation: start with the parts current lessons already use, and let AI draft with human review.
- **Pictures:** clear, wordless drawings take effort. Mitigation: a few shared SVG building blocks (gear, axle, frame) reused across topics.
- **Two places to edit:** a lesson's `machines` list can go stale. Mitigation: the build check, plus "Used in" computed rather than typed.

**13. Owner actions**
- Approve this spec, or ask for changes.
- Review the first three example topics after step 1.

## 14. Try it: an interactive machine in every topic (owner, 2026-12-13)

The owner had a prototype made elsewhere (a desktop "multi-mechanism machine simulator": compound gears, four-bar linkage, crank and slider, cam and follower, belt and pulley, Geneva drive, a combined geared crank-slider; sliders, motion trails, speed arrows, live numbers, CSV export). It shows the right idea; we rebuild it in our own code and format (our brand, phone layout, i18n, accessible, correct physics, levels, challenges), using it only as a reference.

### 14.1 Two kinds of Try it

| Kind | Topics | What the learner does |
|---|---|---|
| **Moving machine** | gear-train, crank, cam, linkage, pulley, geneva-wheel, rack-and-pinion, worm-gear, ring-gear, ratchet, scissor-lift, lever, wheel-and-axle, universal-joint, flywheel, spring, damper (17) | The mechanism animates; every number that matters is a slider (teeth, lengths, speed, load, stiffness) |
| **Feel the difference** | bearing, bushing, thrust-washer, collar, pin-and-key, threaded-fastener (6) | One or two sliders compare with and without the part (how long a wheel spins with more friction; a wheel slipping on its axle as the load rises until a key is added; turns of a bolt to move 1 cm by thread size) |

### 14.2 Requirements

| ID | Requirement |
|---|---|
| TI-1 | **Every Machines topic has a Try it** (14.1), on the topic page and openable from any lesson that uses the topic. |
| TI-2 | **One shared engine** in `packages/sim` (beside the robot world): mechanisms described as data (`content/machines/<id>/try-it.json`: parts, joints, sliders with ranges and units, what to measure); new mechanisms are added as data plus review, with code only for a new kind of joint. |
| TI-3 | **Correct physics, plainly bounded:** gear and pulley ratios, linkage positions (and a clear message when a linkage locks), crank-slider positions and speeds, cam lift, Geneva indexing, rack travel, worm reduction, planetary ratios, lever balance, spring and damper motion. Losses ignored and said so; lengths in real millimetres at the template's true scale. Unit tests against worked examples. |
| TI-4 | **Three levels on the same machine**, chosen by grade (or the teacher): **Junior** (spin and watch, one big slider, picture questions: faster or slower, same way or opposite, no numbers); **Grades 4–7** (whole numbers, "turns 3 times for 1", teeth counted on screen); **Grades 8+** (real units, RPM, torque, speed arrows, motion trails, a live graph, CSV export like the lab's serial window). |
| TI-5 | **Predict first:** each Try it opens with one prediction question (*which way will the last gear turn?*) answered before Start; the answer is shown against what happens (PRIMM). |
| TI-6 | **Phone first:** the machine on top, big sliders below, Start/Pause and Step; works at 360 px and in landscape; our colours and icons; no emoji; motion pauses when off screen or after 60 seconds untouched (battery). |
| TI-7 | **Accessible:** a live text description of what is moving and the current values; sliders keyboard and screen-reader friendly; reduced motion respected (step mode). |
| TI-8 | **Low data and offline:** the engine loads only on topic and lesson pages that use it, under 40 KB compressed; mechanisms are small JSON; works offline after the first visit. |

### 14.3 Named challenges

| ID | Requirement |
|---|---|
| TI-9 | **3–5 named challenges per topic** (for example on gear-train: *Slow and strong*, *Same way round*, *Exactly 30*), stored as data with the Try it: a name, a goal in plain words, the measure, a **target range** (*3, 4 or 6 times slower*), a margin (default 5%), hints and the level. |
| TI-10 | **Different numbers for each learner:** the target is drawn from the range each time a challenge starts, so neighbours can't copy and a replay is new; a teacher can **fix one target for the class** for a discussion or a test. |
| TI-11 | **Checked on the device:** a challenge is solved when the measure stays inside the margin while the machine runs (or on Check for still machines); works offline and syncs when online (M5). |
| TI-12 | **Stars, not scores:** 1 star for solving, 2 for solving within a set number of slider changes, 3 for a correct prediction before moving any slider. No class rankings (badge wall rules). |
| TI-13 | **Hints after two tries,** in plain words (*a bigger gear on the output makes it slower*); Junior hints are pictures with the words spoken. |
| TI-14 | **Linked everywhere:** a teacher can set a challenge as an assignment (submissions; the solved settings and a snapshot as evidence); solved challenges count towards Machines badges; an organiser can use a challenge as a competition round with one fixed target. |
| TI-15 | **Build it for real:** once solved, *Print this machine* makes a true-size cutout template (crank arm, gear wheels, cam, linkage arms) from the slider values through the template generator, with the parts list and rand prices from the catalogue. |
| TI-16 | **Drive it with code (Grades 7+):** a simulated micro:bit motor can drive the input; a Phase 2 lesson pairs a Try it with a program (for example, the combined machine running for 3 seconds then stopping). |
| TI-17 | **Content and review:** Try its and challenges are content (in_review → published, reviewed_by set), editable in the back office's topic review; AI can draft challenges (helper service, caps), never publish them. About 100 challenges at launch, written with the topics. |

### 14.4 Work plan (queued in `docs/next.md`)

- **TI-a** engine, data format, levels, predict first, phone layout, accessibility; the first 7 from the prototype: gear-train, linkage, crank, cam, pulley, geneva-wheel and a combined gear-and-crank machine (TI-1 to TI-8).
- **TI-b** named challenges with ranged targets, fixed class targets, stars, hints, on-device checks (TI-9 to TI-13), with 3–5 challenges for the first 7.
- **TI-c** assignments, badges, competition rounds, Print this machine, drive with code (TI-14 to TI-16).
- **TI-d** the other 10 moving machines, then the 6 Feel the difference parts, each with its challenges (TI-17).

### 14.5 Acceptance criteria (Try it)

1. On a 360 px phone a Grade 5 learner solves *Slow and strong* on the gear train with a target drawn for them, gets a hint after two tries and prints the solved gears as a template.
2. A Junior learner answers *faster or slower?* with pictures and spoken words, with no numbers shown.
3. Two learners side by side get different targets; a teacher's fixed target gives both the same one.
4. A Grade 9 learner exports the crank-slider's position and speed as CSV.
5. A four-bar linkage with impossible lengths shows *this linkage locks* and why, instead of breaking.
6. Every one of the 23 topics has a Try it and at least 3 challenges, all reviewed.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-28 | First draft from the build-plan brainstorm: topics with their own lessons, one library in three places, tab named Machines |
| 0.2 | 2026-11-28 | Approved; build now. Body is "How it works" and "Try it" (stand-ins from front matter); `picture.svg`; filters move to step 2; step 1 built |
| 0.3 | 2026-11-28 | Step 2 built: "Parts in this robot" with cards, grade and part filters; lessons tagged where the example topics are used (the rest with step 4) |
| 0.5 | 2026-11-28 | Step 4 built (in review): 15 more topics with pictures, three gear topic lessons with templates, lessons tagged |
| 0.22 | 2026-12-15 | TI-d1 built (TI-3, TI-17): three more kinds in the engine, **rack** (a pinion moves the rack 2π × its pitch radius a turn), **worm** (each turn moves the wheel on by its number of threads) and **planetary** (a sun drives three planets inside a fixed ring with sun + 2 × planet teeth; the carrier turns the same way at sun ÷ (sun + ring) of the sun's speed), each with worked-example tests. The rack and pinion, worm gear and ring gear topics have their Try its (in review), three challenges each with every target reachable at every level, and Print this machine (the pinion and rack; the worm wheel, with the worm wound from rubber bands; the sun, planets and carrier, with the ring from corrugated card). The topic page's CI size line moves from 60 KB to 70 KB: the engine grows with each kind and every topic page carries it (the library page stays under 60 KB). |
| 0.23 | 2026-12-15 | TI-d2 built (TI-3, TI-17): five more kinds in the engine, each turned by the motor's crank so the speed slider stays the first part's turns a minute: **ratchet** (the arm swings through the swing slider's degrees; the pawl slides over the part of a tooth left over, then pushes the wheel on by whole teeth, and a holding pawl stops it going back), **lever** (a first-class beam tipping 15° each way; push = weight × load arm ÷ effort arm, the beam's weight and friction left out), **wheel and axle** (a winch: push = weight × axle ÷ wheel, the load rising one axle's distance round a turn), **scissor** (crossed arms in stages, one foot slid by the crank; each stage stands √(arm² − width²) high, and it locks when the crank pulls the feet too close) and **u-joint** (a Hooke's joint: the second shaft turns as often as the first, between input × cos(angle) and input ÷ cos(angle)). A new prediction, **effort** (more or less push, after a change), and the units degrees and grams. The ratchet, lever, wheel and axle, scissor lift and universal joint topics have their Try its (in review), three challenges each with every target reachable at every level (Junior goals in words, not numbers), and Print this machine (ratchet wheel, arm and pawls; a beam or two arms; wheel and stacked axle discs; the scissor arms; two shaft holders for a bought universal joint). |
| 0.24 | 2026-12-15 | TI-d3 built (TI-3, TI-17): three more kinds, **flywheel** (a solid disc stores ½ × (½ m r²) × ω²; the motor gives it a push of energy once a turn and friction takes as much back, so its speed changes by about that push ÷ (I ω²), and with the motor off it coasts energy ÷ push turns), **spring** (Hooke's law: a weight stretches it weight × g ÷ stiffness; it bounces on its own √(stiffness ÷ mass) radians a second, and a crank shaking its top near that speed makes the bounce grow: resonance, with a little damping so it stays finite) and **damper** (the same with a damping slider, as a share of just enough to stop the bounce; the biggest bounce at any crank speed is shake ÷ (2ζ√(1 − ζ²))). A new prediction, **coast** (longer or shorter with the motor off). The flywheel, spring and damper topics have their Try its (in review), three challenges each, and Print this machine (the flywheel disc, with coins taped on; a top bar for a rubber-band spring and a cup of coins, the damper a bowl of water). |
| 0.25 | 2026-12-15 | TI-d4 built (TI-3, TI-17), so every Machines topic has a Try it (TI-1): the six **Feel the difference** parts as kinds in the same engine, each with a switch for the part. **bearing** and **bushing** (a solid wheel spun up and let go slows by 2μ g r ÷ R², whatever it weighs: rubbing card μ ≈ 0.6, a straw bushing ≈ 0.25, a ball bearing ≈ 0.005, typical values said as such), **thrust-washer** (the push at a turntable's rim to turn it under a load: μ × weight × ⅔ × the rubbing ring ÷ the rim; card on card 0.5, a washer 0.15), **collar** (a snug hole holds about 100 g of sideways push, a glued collar about 1000 g), **key** (a drum's grip alone holds about 150 g on a 20 mm drum; with a key it lifts the load) and **thread** (1 cm takes 10 ÷ pitch turns). Two new predictions, **holds** (yes or no) and **turns** (more or fewer). Each topic's Try it (in review) has a Junior challenge (switch the part on) and two with numbers, and Print this machine (a stand-in for each part). Topic pages now carry only their own machines' words (names, sliders, measures, challenges; the print words stay on the print page), which took the topic page from 70.8 KB to 63.4 KB. The challenge reachability test now steps each slider by its own step. |
| 0.26 | 2026-12-16 | FR-11: the picture key under every topic picture (owner report) |
| 0.27 | 2026-12-16 | Voice VO-d3: Read to me on every topic page (how it works, read aloud), behind the voice module's topics sub-switch. The topic page's CI size line moves from 70 KB to 80 KB for the player. |
| 0.21 | 2026-12-15 | TI-c2e2 built (TI-16): the Phase 2 lesson *Gears your code turns* (`p2-gears-01`, Grade 7, in review, on-screen only) pairs the gear train Try it with a starter program that runs the motor for 3 seconds when A is pressed, then stops; learners count the driver's and follower's turns, change the time and work out the turns from the teeth. The gear train topic lists it. |
| 0.20 | 2026-12-15 | TI-c2e1 built (TI-16): a lesson's new front matter field `machine_drive` names a Machines topic with a Try it (checked at build, and it needs a `starter_program`). Its starter link opens the editor with that machine beside the on-screen micro:bit, turned by the program's motor: forwards turns it, reverse turns it backwards, stop stops it, and the speed sets how fast (100% is 60 turns a minute, `driveRpm` in `packages/sim`). The machine comes from a small file per topic (`/tryit/<topic>.json`, kept offline), so the editor never loads the Machines pages' code. The words beside it say whether it is stopped or turning, which way and how fast. |
| 0.19 | 2026-12-15 | TI-c2d2 built (TI-14): the competition form offers **Try it round**, with the challenge and one of its targets chosen from the site's Try its (`set_competition_challenge`); the competitions list, each organiser's own list and the leaderboard cards name the round's challenge and target (`tryit_round_challenges`, migration 0213, only for rounds the person may see). Learners find the rounds they may enter on a new page, **Try it rounds** (`/machines/round/`, `tryit_rounds_to_enter`), which opens the machine on the round's challenge and target; once solved, *Enter it in the round* goes back to that page with the machine's settings and solving time in the address. There the entry is kept on the phone (read once; offline it waits) and sent with the learner's own session (or the signed-in adult's) to the competition service, which decides the score. The round page's code stays off the topic pages (topic page budget). The lab and Try it now reach the topic page through a slot from each kind's own page, so Machines pages no longer load the electronics lab's styles. A Try it round has no event template: it is one challenge, not an event built from blocks. |
| 0.18 | 2026-12-15 | TI-c2d1 built (TI-14): a new competition format, **Try it round** (`tryit_round`, migration 0212), under the simulator challenges switch. The organiser (or a competition manager, for an official one) chooses one challenge and one of its targets while it is a draft; it can't open without them. An entry is the machine's slider values: the competition service checks every slider is the machine's own and in range, works out the measure in `packages/sim` and records the entry as the service role, done when on target, scored 100 at the exact target down to 1 at the edge of the margin, then by solving time; never a result from the phone. Entries go in `competition_entries` with the challenge as the course, so leaderboards, results, certificates and statistics work unchanged. The organiser's screen and entering from Try it follow in TI-c2d2. |
| 0.17 | 2026-12-15 | TI-c2c2 built (TI-14): a signed-in learner who solves a challenge set for their class can *Hand it in to your teacher*. It goes through the hand-in outbox (offline first) as a submission of its own kind (`challenge`, migration 0211; `hand_in_challenge` refuses a challenge not set for one of the learner's classes) with one small JSON file: the machine, its slider values when solved, the target, the stars and the changes. The snapshot is that file drawn: the teacher opens *See the machine as they set it* (Print this machine at those settings) from the class's hand-ins, so no picture is uploaded (low data). Challenge hand-ins stay out of the project library's share list. |
| 0.16 | 2026-12-15 | TI-c2c1 built (TI-14): a teacher or coach sets Try it challenges for a class, a parent for their family group (*Try it challenges set for them* on the account page; `class_challenge_sets`, migration 0210): only challenge ids and, per challenge, one target for the whole class or none, stored on the class, never on a child. A signed-in learner's Try it shows them first, marked *Set for you*, with the class's target; the last sets are kept on the phone per learner for offline. Handing in the solved settings and a snapshot follows in TI-c2c2. |
| 0.15 | 2026-12-15 | TI-c2b built (TI-14): a badge rule `challenges_solved` counts solved Try it challenges, in one Machines topic or in all, only those on the site. The certificate service awards them from the learner's kept stars (`badge_challenges`, migration 0209; challenge ids only, with the parent's *record* consent), when Try it or the learner's page sends new stars and in the nightly check; Try it says when a badge was earned. Two draft badges: *Machine Explorer* (5 challenges) and *Cam Challenger* (3 cam challenges). A badge's next-step outline on the badge wall stays for lesson badges. |
| 0.14 | 2026-12-15 | TI-c2a built (TI-14): when a learner is signed in on the phone, each solved challenge's best stars are also kept with their account (`challenge_stars`, migration 0208): only the best go, never lowered, written only by the learner through `record_challenge_stars` with the parent's *record* consent, read by the learner, their parent or guardian and their teachers, removed when consent is withdrawn. Solved offline, the stars wait in that learner's own outbox on the phone and go with their own session (from Try it or the learner's page). Try it shows the best of the phone's and the account's stars, and says they are kept. Challenge ids are unique across all Try its (build check). Badges, assignments, rounds and code follow in TI-c2b to TI-c2e. |
| 0.13 | 2026-12-15 | TI-c1 built (TI-15): once a challenge is solved, *Print this machine* opens `/machines/print/?kind=<kind>&<slider>=<value>…`, which draws the machine's parts at true size on A4 sheets (gear wheels from the template generator's gear, arms as strips with holes the slider length apart, cam disc with its off-centre hole, pulleys, Geneva wheel and driver; a part too long for A4 gets a note to draw it by hand), lists what else is needed from the parts catalogue with rand ranges and a total, and gives every measurement to draw the parts by hand. The page checks every value against the slider's range and step and shows nothing for anything else. |
| 0.12 | 2026-12-15 | TI-b2 built (TI-10 to TI-13): once the prediction is answered, *Challenges* lists the machine's challenges for the level, with the stars already earned. A challenge starts from its own slider values with a target drawn for this go and says its goal; it is solved when the machine runs on target for a second or on *Check*. A slider counts as changed when it is let go. After two wrong *Check*s one hint shows, then one more each try; Junior can hear the goal and the hints. Stars are kept on the device (best only); sync with accounts comes with TI-c's assignments. *Same target for the whole class* gives a link (`?tryit=<id>&target=<n>`) that gives everyone who opens it that target, with a note that the teacher chose it. Junior hints are words read aloud, not yet pictures (with TI-d). |
| 0.11 | 2026-12-15 | TI-b1 built (TI-9, TI-10, TI-12): `challenges` in `try-it.json`, 3 to 5 once published: `id` (lower-case words joined by `_`, used once across topics; words in the site's translations as `tryit_ch_<id>_name`, `_goal` with `{n}` for the target, `_hint_one` to `_hint_three`), `machine`, `measure` (one that keeps still while the machine turns: ratio, speed, stroke, rise, swing, step…), `targets` (one drawn each go, never one the machine already meets at the start), `margin` (default 5%, 0 for exactly), `percent`, `levels` (at Junior only the junior slider moves, and the goal has no number), `hints` (1–3), `changes` (solved within this many slider changes earns the second star; the third is for a right prediction as well) and an optional `start`. A test shows every target can be reached at every level it is offered at. 19 challenges for the first 6 topics (in review). |
| 0.10 | 2026-12-15 | TI-a3 built (TI-1, TI-4): Grades 8+ *Show speed arrows*: an arrow on each moving joint and slider and on the rim of each turning part, as long as the distance it moves in a quarter of a second (cut to fit), none on a part standing still. A lesson page shows *Try it on screen* with the machines of the Machines topics it uses (at most three), the same as on the topic page. TI-a is done. |
| 0.9 | 2026-12-15 | TI-a2 built (TI-1, TI-4 to TI-8): *Try it on screen* on each topic page with a published `try-it.json` (in review ones show while drafts are shown), loaded only when the learner taps *Start the machine on screen*. Predict first (the answer shows after Start), three levels remembered on the device (Junior: one big slider, no numbers, picture answers and *Hear the question*; Grades 4–7: whole numbers and "turns 3 times for 1"; Grades 8+: every measure in real units, the path traced, a live graph and *Save as CSV*), Start, Pause, Step and Start again; pauses off screen and after a minute without a touch, no auto start with reduced motion; a lock says why; meshing gears drawn with their teeth interlocked; live words for screen readers at most every 2 seconds; `reviewed_by` in `try-it.json`. Speed arrows and opening from a lesson page move to TI-a3. |
| 0.8 | 2026-12-15 | TI-a1 built (TI-2, TI-3): the engine `packages/sim/src/tryit.ts` (pure, no DOM, no words) and the format of `content/machines/<id>/try-it.json`: `format`, `version`, `status`, and 1 to 3 `machines`, each with an `id`, a `kind` (gear-train, crank-slider, four-bar, cam, pulley, geneva, geared-crank), a slider for every number its kind has (each inside the kind's widest range, on whole steps), the `junior` slider, the `predict` question (direction, speed, stroke or turns-fully, as the kind allows) and an optional `change` the question is about. For any values and time the engine gives the shapes to draw (millimetres at true scale, gears at module 2) and the measures (ratio, output speed, same way, turning force, stroke, slider position and speed, lift, belt speed and length, Geneva step and rest), or a lock with its reason: a linkage that can't be joined up, a rod no longer than its crank, pulleys that touch. A linkage that breaks Grashof's rule rocks between its limits instead of turning. The prediction's answer is worked out from the machine. Unit tests use worked examples. First machines (in review): gear-train, linkage, crank (crank and slider, geared crank), cam, pulley, geneva-wheel. |
| 0.7 | 2026-12-13 | §14 Try it in every topic (owner): two kinds (17 moving machines, 6 Feel the difference), one data-driven engine, three levels, predict first, named challenges with ranged targets per learner, stars, hints, assignments, badges, competitions, Print this machine, drive with code (TI-1 to TI-17); TI-a to TI-d queued |
| 0.6 | 2026-11-29 | The engine is shared with Electronics (§6); Machines behaves as before. Topic grades show as a range ("4–6") |
| 0.4 | 2026-11-28 | Step 3 built: topics reviewed and withdrawn in the back office (migration 0030), topic translations; FR-5: a withdrawn topic leaves the strips instead of failing the build |
