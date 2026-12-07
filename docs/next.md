# Next: the build queue

> Kept by the **planning chat** (Claude on claude.ai, with the owner). Worked by **Claude Code**.
> Owner's standing message to Claude Code: *"Pull main and do the next item in docs/next.md."*

## How this file works

- **The planning chat** brainstorms with the owner, writes or updates the spec in `docs/specs/`, then adds items here in order. It changes only specs, this file and other planning docs, never code.
- **Claude Code** pulls `main`, takes the **first unticked item**, reads CLAUDE.md and the spec it names, builds it (one PR per item, CI green, merge), then:
  - ticks the item here (`[x]`, date, PR number) in the same PR;
  - marks the step *(built)* in the spec's work plan;
  - if the build had to change the plan, adds a dated note under **Notes from the build**.
- An item marked ⏸ is a stop. Claude Code finishes everything before it, then waits for the owner. The planning chat removes the ⏸ when the owner approves.
- Anything only a person can check goes into `docs/test-plan.md`, as CLAUDE.md §9.10 says.
- If an item is unclear or touches money, children's data or safety, stop and ask the owner (CLAUDE.md §9.9).
- **CLAUDE.md versions:** only Claude Code bumps the version line and adds history rows (CLAUDE.md §9.11), so the two never collide. The planning chat lists its content changes below; Claude Code logs them in its next PR and removes them here.

## CLAUDE.md changes to log

*(Planning chat adds a line per content change; Claude Code turns each into a history row and deletes it.)*

- §10 Don'ts: no colours, fonts, icons or banners outside the corporate identity in `docs/brand.md` (planning chat, 2026-12-06).

## Legal questions for the planning chat

*(Owner decision 2026-12-05, CLAUDE.md §7: the planning chat, RFA Brainstorming, writes every legal requirement into `docs/legal/lawyer-review.md`. Claude Code lists questions here; the planning chat moves each into the review pack and deletes the line.)*

- **ASM-6c2 moderators outside the school** (assessment §5.7 FR-Q3, FR-Q5): showing learners' locked work (photos, programs, notes, by Learner ID only) and the school's marks to cluster, district and provincial moderators through expiring links, and the printable moderation pack. To be built behind a `moderator_links` legal switch, off until the lawyer signs off; the review pack needs a row for it to name (what the school's data-processing agreement must allow, and how long a link and its log are kept).

- **ASM-6e2 formal records kept for 5 years** (assessment §5.10 FR-X2, NPA 26 and R17). **Owner decision 2026-12-06:** a parent's deletion request overrides retention: the child's formal records are deleted with the account, and the school keeps what it printed (record sheet, SA-SAMS capture sheet, teacher file). Still for the lawyer: (1) may Robots For All, as the school's operator, keep formal records for 5 years when the parent's account has gone dormant (no deletion request), and then archive them to the school; (2) does the parent notice at enrolment and at deletion need to say that deletion removes the school's digital formal records; (3) who at the school may download the archive. To be built behind a `formal_retention` legal switch; while off, deletion and dormancy work as today.

- **EV-f part 3 terms and conditions** (owner decision 2026-12-07, below): every registration (class teams and guest teams) will ask the entrant to accept the event's terms and conditions, with the version recorded. The planning chat writes the terms text and its lawyer-review row (what the terms must say for children and for parents or guardians, who accepts for a child, and how changes to the terms are handled); Claude Code builds the acceptance step behind the `guest_teams` switch for guests. Owner answers (2026-12-07): the terms are ours, one versioned document published by the owner after the lawyer, with an outside organiser's extra terms added per event; class registrations are asked only once a version is published.

- **EV-f part 3a guest members' gender** (built 2026-12-07): each guest member now gives female or male, required like enrolment (impact reporting). Please add it to the guest teams row in `docs/legal/lawyer-review.md` (the legal basis for recording a guest child's gender for the outside body's report).

- **EV-f part 3c guest winners' names** (built 2026-12-07): a guest member's name goes into the winners' export for the outside body only when the event asks for the `names_to_outside_body` consent and that member's consent (a parent's for a child) is recorded; otherwise it is counted as *Names not shared*. Please confirm this in the guest teams row of `docs/legal/lawyer-review.md`, and whether templates for outside bodies must always ask for that consent.

- **EV-f part 3d event terms** (built 2026-12-07): the owner publishes our event terms from the back office (*Event terms*) with a note of the lawyer's sign-off; nothing is asked until the first version is published. The adult who registers a team (a teacher for a class team, a guest team's coach) accepts the current version and the organiser's extra terms for the whole team, once per event and again after a change. Still needed from the planning chat: the terms text and its lawyer-review row, including whether that adult may accept for the children in the team or a parent must accept too (guest teams already record a parent's consents per child).

## Queue

### Fix first
- [x] **BRAND-2: corporate identity** (done 2026-12-07, parts below) (`docs/brand.md` v1.6, owner 2026-12-06/07; app screens §5b: layout reference `brand/layouts/`, Lucide icons from `brand/icons/` through `icons.json`): retire the cardboard palette; design tokens and components from §2–5 (white page, greys, petrol, deep petrol links, petrol 1 banner for home, public pages, learner spaces and back office, space banners aqua sky (schools and teachers) and sea glass (families and clubs), white dot grid, straight-edged banners, sunflower gold `#F7C11A` and gold tint chips with gold-ink text only, no orange, outlined icon tiles, cards, bottom menu, buttons, dark mode); apply to the site, back office, judge app, certificates, badges and printed sheets (§2.5); a unit test that every text and background pair in the tokens meets AA (4.5 : 1, or 3 : 1 for text 24 px and up, which is the only size allowed in white on petrol 1); 360 px screenshots of home, a lesson, a school space, a family space and the back office home in the PR. Logo: the owner adds the files to `brand/logo/` (repo root); use the horizontal lockup in the header, the mark for the favicon and app icons (`RFA_app_icon_*` in the web manifest), the reverse mark on petrol; until the files are in, keep the text wordmark and leave a test that fails once `brand/logo/` exists but isn't wired in.
  - [x] Part 1: colours (2026-12-07, #354): the site's tokens from brand v1.5 (white page, greys, petrol buttons, deep petrol links, banners, soft fills, gold chips, dark mode), a test that every text and background pair meets AA (3 : 1 only for white on petrol 1) and that the tokens use only brand colours, form field edges at 3 : 1, the back office palette, browser and app theme colours, certificate ink and accent, and the cardboard frames on Junior and Stories screens.
  - [x] Part 2a: logo and icons (2026-12-07, #355): the owner's brand pack in `brand/` (logo lockups, marks, app icons, 17 Lucide icons with `icons.json` and their licence, layout reference); the header shows the logo file (reverse in dark mode), favicon and app icons from the pack; `Icon.astro` draws mapped icons in the current colour; shared banner (straight edge, dot grid, white text 24 px and up), card, tile (4 per row, 16 px radius) and gold chip styles; the public home page with the tagline banner and tiles for the places the public site has (Lessons, Code, Machines, Electronics, Badges, and Compete once accounts are on); a test that the served copies match the pack, every mapped icon exists and the header uses the logo file.
  - [x] Part 2b1: the learner's home on `/me/` (2026-12-07, #357): banner with the greeting, a Continue card for the lesson last opened on this phone (slide x of y and a progress bar when the slides were used; only the lesson id, title and slide, kept on the phone), icon tiles (Lessons, Code, Simulate, Machines, Electronics, Compete, Badges; Together once Build together has a page), This season (the running season, else the next, a gold New chip in its first 30 days) and the bottom menu (Home, Learn, Profile, Menu; Inbox once learners have one).
  - [x] Part 2b2: the back-office home (2026-12-07, #358): the logo file in the back-office header with the label "Back office"; a greeting banner; summary cards, 2 per row (waiting for review, legal switches on, events this month, AI spend this month in whole rands) from one role-checked call, `back_office_summary()` (migration 0113: legal switches and AI spend for owners only; a card shows only where the person can open its page); icon tiles Review, Events, Impact and Switches by role.
  - [x] Part 3a: no orange (owner chose B for all, 2026-12-07; #356): coding blocks Motors petrol 2, Motor driver deep ink, Lists ink 2 (toolbox label and icon too); Junior Repeat cards gold with gold-ink pictures and When tapped cards gold ink (in the app, Stories, printed cards and mission sheets); the Junior board grey, current mission gold tint with a petrol edge, gold stars and tiles; Stories' brown selection edges petrol. Pictures of real things keep their colours.
  - [x] Part 3b1: the rest of the screens (2026-12-07, #359): aqua sky banners on school and teacher pages and sea glass on family pages, small space banners for each school, club and the family on *Your account*; one error colour token and gold-tint warnings (no screen falls back to a colour of its own, checked by a test); Electronics family colours, Junior part selection, back-office notices and table lines from the palette; banners print as ink.
  - [x] Part 3b2: the code editor and simulator (2026-12-07, #360): petrol top bar, switch and Download button, white secondary buttons with petrol edges, brand-grey workspace, gold Junior link; robot world with a petrol robot and trail on a white floor (a test keeps every world colour at 3 : 1); badges and the season badge in the palette (tested); certificate medals; Junior and Stories frames (selection edges, beige backgrounds, the orange bus). Printed sheets were already black and grey.
- [x] **BRAND-1: brand words check** (done 2026-12-06, #328; nothing said "LEGO"; the on-screen micro:bit's touch logo is now a plain pad, build rfa9) (`docs/kit-design-rules.md` §3, CLAUDE.md §10): a build check that fails when learner-facing content or translations (lessons, topics, recipes, courses, catalogue, `content/i18n`, site pages) say "LEGO" (any case; suggest "brick-system compatible"), and a check that no micro:bit logo file is served; fix anything it finds. Planning docs (specs, `docs/`) are exempt.

- [x] **SEC-1: clear the new npm audit findings** (done 2026-12-02, #216: cross-spawn 7.1.2, ws 8.23.1) (2026-12-02: CI's `npm audit --audit-level=high` now fails on every branch: cross-spawn 7.0.0–7.0.6 critical, GHSA-ghv9-86vm-4v8m; ws 8.0.0–8.22.2 high, GHSA-37g9-w4hg-h9qr, through miniflare, wrangler, @cloudflare/vite-plugin and @astrojs/cloudflare). Update to fixed versions (overrides where a parent hasn't caught up), keep the lockfile committed, record any breaking change in the PR, and keep every check green. CLAUDE.md §7: high and critical findings are fixed before merging.

### Junior (spec `docs/specs/junior.md` v0.5, CAPS alignment approved 2026-11-28)

- [x] **J-8a: rebase PR #143 (Grade R–2 lessons and six draft lessons).** (2026-11-28, #155; lessons rewritten around R and D codes, owner's choice)
  - Rebase onto `main` and rename it step 8 (the spec renumbered the steps).
  - Give its three missions (`bee-first-steps`, `bus-round-corner`, `rhino-count-steps`) the fields step 3 made required: `grades` (0 = Grade R), `term`, `caps`, `kind: build` and `mode`.
    - Grades R–1 use `arrows`; Grade R Terms 1–2 use `arrows-slide`; Grade 2 uses `turns`.
    - `best` counts **cards**: a repeat number is part of its card.
  - Tag each lesson with its CAPS codes (R.1–R.7, D.1–D.10): the list, with the grades each code applies to, is in **`docs/caps-foundation-codes.md`**.
  - Keep the edits to the lesson filters, lesson page, i18n, the spec and CLAUDE.md in line with what's on `main` now: the Machines "Part" filter and "Parts in this robot" (#144), and Junior step 3 (#146).
- [x] **J-4: mission kinds and card limits** (spec FR-12, FR-14). (2026-11-28, #152)
  - Mission kinds: `complete` (fill the gaps), `fix` (debug a given program), `predict` (tap the square where it ends), `choose` (2–3 programs), `shorten`.
  - Exact card sets (Parsons) or a maximum number of cards; the palette shows how many are left.
  - 12 missions across Grade R Terms 1–4, Grade 1 and Grade 2, each tagged with grades, term and CAPS codes.
- [x] **J-5: Grade 2 board features** (FR-13): things to collect, goals in order, no-go squares, start or finish outside the grid, jump, the IF coloured tile. Add 4 missions. (2026-11-29, #157)
- [x] **J-6: patterns** (FR-12 `pattern`): copy, complete, find the error, make your own. Add 4 missions. (2026-11-29, #158)
- [x] **J-7: teacher tools** (FR-15, FR-16). Owner approved the plan (2026-11-29); built in two PRs: **J-7a** planner, printables and pairs mode (2026-11-29, #161); **J-7b** recorded observations (2026-11-29, #162).
  - a mission planner by grade, term and CAPS code;
  - a printable observation checklist (nicknames only) and the Annexure B rubrics;
  - teacher observations recorded with M5 records, offline-first, with no automatic marks;
  - pairs mode on the big screen.
- [x] **Owner review of Junior** (missions, lessons and teacher tools): owner approved, 2026-11-29. Noted: the stories' Speak card has no voice choices yet; that is JS-4, as planned.

### Machines (spec `docs/specs/machines.md` v0.3, approved)

- [x] **M-3: back office.** (2026-11-28, #148)
  - Topics become a content kind in the review flow (draft → in review → published, `reviewed_by` required).
  - Add `machines` to `content/site/withdrawn.json`.
  - Translations as `index.<lang>.md`; `npm run translation-hash` covers `index.md` and `picture.svg`.
- [x] **M-4: starting set.** (2026-11-28, #149)
  - The rest of the topics in spec §2: thrust washer, threaded fastener, pin and key, collar, spring, damper, flywheel, levers and linkages, cams, pulleys and belts, wheels and axles, rack and pinion, ring gear. Each is AI-drafted, marked `in_review`, with a `picture.svg` that has no words.
  - One topic lesson each for the three gear topics (idler train, rack and pinion, ring gear), with cutout templates.
  - Tag every remaining lesson with `machines`.
  - Add the build tests to `docs/test-plan.md` (B61).
- [x] **Owner review of the Machines content.** (owner approved all, 2026-11-29)

### Junior stories (spec `docs/specs/junior-stories.md` v0.2, approved 2026-11-28)

- [x] **Owner approved the stories spec** (2026-11-28). If you already have stories work, push it first as a **draft PR** (don't merge it), describe it in the PR, and adapt JS-1 to reuse it.
- [x] **JS-1: scenes and characters.** Content format, 6 scenes (city, neighbourhood, village, bush, garden, classroom), 12 characters as SVG, a card row per character, ▶ (S-1, S-2, S-7). (2026-11-29, #167)
- [x] **JS-2: Retell and the eight stories.** Picture strips, checking, stars (S-3). (2026-11-29, #171)
- [x] **JS-3: Make your own**, saved on the device (S-4). (2026-11-29, #173)
- [x] **JS-4: voices.** (2026-11-29, #174; owner: no adult natural-voice switch, consent at enrolment and changeable in the account)
  - Recording up to 5 s with the microphone released straight after.
  - Six cartoon filters (Giant, Mouse, Robot, Bee, Boy, Girl), applied **before** storage.
  - No natural voice for children; adults can switch theirs on or off.
  - Deletion on sign-out of a shared device.
  - The consent wording in spec §5: an optional tick at enrolment and in the parent's account; without it, ready-made sounds only (S-6).
  - Add a people check to `docs/test-plan.md`: a lawyer reviews the voice consent wording (it doesn't block the build).
- [x] **JS-5: sets.** Teachers and parents set stories (S-5). (2026-11-29, #177; owner approved the plan)
- [x] **JS-6: big screen, offline, size and accessibility pass** (S-8, S-9). (2026-11-29, #179)
- [x] **JS-6b: one voice at a time** (spec S-10, owner review 2026-11-30: voices are much better, but the helper voice talks over the characters). Helper messages (directions, "Not yet", "Well done", voice and saving messages) wait until every character line, sound and voice preview has finished, then a short pause; only the newest message of each kind; queue cleared on ▶, Stop or leaving; a character speaking stops a helper message. Same on the Junior grid page. Browser test that the two never sound at once. (2026-11-30, #209)
- [x] **JS-6c: one voice at a time on real phones** (done 2026-12-02, #223) (spec S-10 (a)–(f); owner retest 2026-11-30 after #209: the helper still talks over characters at ▶, at the end and when tapping cards or characters). Likely causes seen in the code: `speakLine` reserves the character only after the line loads from IndexedDB; `play()` ends "playing" at the last step while lines are still sounding; "Playing" is spoken at ▶; the helper's end is guessed from the message length; `speechSynthesis.cancel()` is slow on Android. Fix all six points; browser tests with a slow line load and a slow fake speech engine; add a low-end Android people check to `docs/test-plan.md`. Same rules on the Junior grid page.
- [x] **JS-6d: show where to go** (spec S-11; owner 2026-12-02: in story 1 the strip shows the bird and the rhino going to a flag, but the stage shows no flag). Numbered flags on the stage for every `reach` and `place` picture in Retell (same number as the strip picture), the place's own picture in the strip for `place`, green when reached, the same flags on the printed sheet, screen-reader labels, and a build check that every target is on the stage, not a start square, and reached by the solution. (2026-12-02, #225)
- [x] **JS-6e: layout as asked** (done 2026-12-03, #238; owner while building: the microphone goes below the ×5 card instead) (spec step 6e; owner 2026-12-03: stories work, but the controls weren't moved as requested in #228): top to bottom: story stage → **control bar** (▶, undo, big screen; New and Save) **right under the stage** → Characters → **microphone** (record, choose a voice) **where the control bar was** → cards. Same tab order; browser test at 360 px that the stage and bar show together after ▶ and the microphone shows after tapping a character.
- [x] ⏸ **Owner review of stories**: approved by the owner 2026-12-03 (layout, voices, timing and flags). (After JS-6e: check the layout on https://drafts.robot-for-all.pages.dev/code/junior/stories/; voices, timing and flags approved 2026-12-03).

### On-screen radio (spec `docs/specs/sim-radio.md` v0.1, approved 2026-11-29)

- [x] **SR-a: two on-screen micro:bits and the radio relay** (SR-1 to SR-8, SR-10): Add a second micro:bit, micro:bit 1 / 2 switch, relay by group, "📶" on receive, two-program project files, flash either program, offline. (2026-11-29, #183)
- [x] **SR-b: two tabs on the same device** (SR-9, `BroadcastChannel`, nothing over the network). (2026-11-29, #184)
- [x] **SR-c: radio lesson** `p2-radio-01` *Rhino collar: send a reading by radio* (Grades 7–9), two-program starter, answer sheet, `in_review`; build test and low-end phone check in `docs/test-plan.md`. (2026-11-29, #186)

### Electronics (spec `docs/specs/electronics.md` v0.1, approved 2026-11-29)

- [x] **E-1: Microcontroller basics** (`p2-mcu-01`, spec §7, EL-9, EL-10): lesson, starter program, answer sheet, CAPS RS.4.1; `p2-display-01` lists it as a prerequisite; the "Do Microcontroller basics first" note (device flag for signed-out learners); build test in `docs/test-plan.md`. (2026-11-29, #188)
- [x] **E-2: shared engine and the Electronics tab** (EL-1 to EL-5, EL-8): generalise the Machines engine over content kinds (Machines tests unchanged); `/electronics/` with the five families; `electronics` lesson field (ignored by `translated_from`) and the combined strip; topics `microcontroller` (board comparison), `button`, `led`, `buzzer-speaker`, `battery-pack`. (2026-11-29, #190)
- [x] **E-3: maps** (EL-6, EL-7, spec §5): robot body, two-wheel car, rhino tracker collar (no motors); wordless SVGs, tap-to-card, numbered list. (2026-11-29, #192)
- [x] **E-4: back office** (EL-13, EL-15): review flow, withdrawal, translations, electrical-safety checklist item. (2026-11-29, #194)
- [x] **E-5: starting set** (spec §2): the remaining 23 topics, `in_review`; tag Phase 2 and 3 lessons. (2026-11-29, #195)
- [x] **E-6: teacher view** (EL-11): Microcontroller basics column and "taught on paper" in M5 class progress. (2026-11-29, #197)
- [x] ⏸ **Owner review of Electronics.** Approved by the owner on the drafts preview (2026-11-30).

### Robot parts, next steps (spec `docs/specs/robot-parts-next.md` v0.3, approved 2026-11-29; after Electronics)

- [x] **RP-1: parts catalogue and "What you need"** (done 2026-11-30, #211, #212) (§2.1, §2.2, §2.4): `content/parts/catalogue.json` with dated rand ranges and how each part is shared; build checks (unknown ids, over 6 V, coin cells, LiPo below Grade 7, prices over 12 months old warn); the lesson section with both totals; parts ids on existing lessons; back-office **Shop → Price list** (§2.5: add parts, edit prices one by one or from a CSV price list, "due for a price check", retire unused parts; shop manager role, reviewed, audit log).
- [x] **RP-2: class kit** (done 2026-11-30, #213) (§2.3): learners and group size → one printed shopping list.
- [x] **RP-2b: Where to buy** (done 2026-12-02, #215) (§2.6): `content/parts/stores.json`, buy links per part, Where to buy on lists and class kits (adults only, plain links, anonymous open counts), monthly link check in the back office.
- [x] **RP-3: more topics** (done 2026-12-02, #219) (§3): 8 Electronics topics from CAPS Table 2-9 and 5 Machines topics, `in_review`, each linked to a catalogue part.
- [x] **RP-4: robot recipes** (done 2026-12-02, #221) (§4): format, `/recipes/<id>/`, the Recipes section in both libraries, "Used in these robots", map links, 5 starting recipes (`in_review`).
- [x] **RP-6: grades filter under the recipes intro** (done 2026-12-03, #239) (owner review 2026-12-03): on the Machines page (and the Electronics page if it has the same layout), move the **grades drop-down** so it sits directly under the "Robots and how they're made" heading and its line "Each robot is a recipe: a few parts working together. Open one to see what each part does." Keep its behaviour and tab order sensible; check at 360 px.
- [x] ⏸ **Owner review** of prices, new topics and recipes: approved 2026-12-03 (all works), with the grades filter fix above.
- [x] **RP-5: Junior part cards** (done 2026-12-02, #229) (§5): 8 wordless cards with sounds on the Junior page.

### Impact reporting (spec `docs/specs/impact-reporting.md` v0.6, approved 2026-11-29)

- [x] **IR-1: who** (done 2026-12-02, #230) (spec §5, §4.1): gender required on every enrolment form (Male or Female only, the same labels on every form; no opt-out), existing accounts asked once at the adult's next sign-in; age band where the grade doesn't give it (no birth dates), school and club province, quintile and area, province for families and personal learners, user type worked out; consent and privacy wording; migration. Add a people check: before go-live, the lawyer reviews this wording and the required gender question (female or male only, no opt-out), with the voices wording.
- [x] **IR-2: counting** (done 2026-12-02, #231) (§4.2): anonymous print counter (buttons and browser print, offline queue, no ids, a site setting to switch it off); "I taught this to N learners" with class gender counts for signed-out teachers; answer sheets returned.
- [x] **IR-3: aggregates** (done 2026-12-02, #232) (§8): nightly `stats_daily`, raw print events deleted within 2 days, reports role (aggregates only), minimum group size 10, ADR-0020.
- [x] **IR-4: report builder** (done 2026-12-02, #233) (§6): measure catalogue, builder, scopes, audience templates, saved reports, PDF and CSV, running cost and incident entry. Teacher training measures (§3) are added once TPD-1/TPD-2 exist; until then they show "not yet available".
- [x] **IR-5: checks** (done 2026-12-03, #242) (§4.3, §4.4): before-and-after checks on `p2-mcu-01` (after Electronics E-1), then one Phase 1 lesson and one Junior mission set; teacher confidence check. Built for `p2-mcu-01` and `p1-crank-01` and the teacher confidence check; the Junior mission set moves to IR-5b.
- [x] **IR-5b: Junior check** (done 2026-12-03, #246) (§4.3): a picture-only before-and-after check for one Junior mission set (no words to read; the teacher runs it with the class, like the observations), counted in `learning_gain`.
- [x] **IR-6: public impact page** (done 2026-12-03, #244) `/impact/` from a reviewed snapshot (§7).
- [x] ⏸ **Owner review of the reports**: approved by the owner 2026-12-03 (IR-4 to IR-6). IR-5b above is still to build; no stop after it.

### Paper use (spec `docs/specs/paper-use.md` v0.1, approved in principle by the owner 2026-12-06)

- [x] **PU-1: sheets on every print** (done 2026-12-06, #326) (PU-1–PU-3): every counted print carries sheets and copies; formal assessment prints (task copies, teacher file, record and SA-SAMS sheets) counted for the school, never the person; the moderation pack counted anonymously; `paper_sheets` in the report builder.
- [x] **PU-2: work on paper and on screen** (done 2026-12-06, #327) (PU-4): `work_on_paper` and `work_on_screen` in the daily stats build and the report builder.
- [x] **PU-3: estimates, moving online and the school view** (done 2026-12-06, #329) (PU-5–PU-8): environmental factors with sources in the back office (off until set), moving-online savings in reports, *Paper and online* for the SMT, totals on `/impact/` through the reviewed snapshot.

### Teacher professional development (spec `docs/specs/teacher-pd.md` v0.5, approved in principle 2026-11-29)

- [x] **TPD-1: course format and player** (done 2026-12-03, #247) (PD-1, PD-2, PD-4 to PD-6, PD-12 training record): `content/courses`, Teacher courses area, checks, feedback, offline.
- [x] **TPD-2: practice tasks, certificates and SACE number** (done 2026-12-03, #248) (PD-3, PD-7, PD-8).
- [x] **TPD-3: Courses 1–3 content** (done 2026-12-03, #249 player, #250 content), *Teaching Coding and Robotics with CAPS*: one course per phase (Foundation ~10 h, Intermediate ~12 h, Senior ~14 h, §4.1); shared modules written once; "Already completed in <course> on <date>" with Repeat module (PD-11), 30-day follow-up (PD-11); one certificate per course; `in_review`.
- [x] **TPD-4: Course 4 content** (done 2026-12-03, #251), *AI and robotics in the classroom, with CAPS* (§4.2, seven modules aligned with the four sources in §4.3), `in_review`.
- [x] **TPD-5a: back office, part a** (§7): Courses review, PD manager role, course reports, flagged reflections. (done 2026-12-03, #252)
- [x] **TPD-5b: back office, part b** (§7): Endorsement, monthly SACE export (format to confirm with SACE, people check B98), read-only SACE reviewer account. (done 2026-12-03, #253)
- [x] ⏸ **Owner review** of the four courses: approved by the owner 2026-12-04 (all four work). Next, outside the build: a teacher pilot; the owner applies to SACE in the next window.

### Competitions (spec `docs/specs/competitions.md` v0.4, approved in principle 2026-11-30)

- [x] **CPT-1: competitions and community organisers** (CP-1 to CP-3): data model, set-up screens, invitations, leaderboard visibility, brackets. *(done 2026-12-03, #254)*
- [x] **CPT-2: simulator entries** (CP-4 to CP-6): enter from the editor, offline entries, server replay, attempts, secret maze days; M5 event batches in the background. *(done 2026-12-03, #255)*
- [x] **CPT-2b: rerun the program itself** *(done 2026-12-05, #287 and #288)* (ADR-0025; spec v0.19 CP-5a, decided 2026-12-05): a headless MicroPython in the competition service reruns each entry's program against the same world in simulated time (the recorded random seed). The score still comes from the recorded calls; the rerun checks them: same calls, order and arguments, each call's time within 5% or 100 ms (settings). A mismatch holds the entry as low confidence for a person to check ("We are checking this run"); a rerun that errors or passes the Worker's limits leaves the replay score, marked "not rerun" (low confidence only in the top 3 or near a cut-off). Keep each rerun result with the entry; update ADR-0025's consequences.
  - *Split by Claude Code (owner decision 2026-12-05, spec CP-5b: the service on Workers Paid, the organiser's device as the fallback, a back-office switch):*
  - [x] **CPT-2b1: the headless rerun** (2026-12-05, #287): the simulator firmware with a virtual clock and a seeded random generator (patch 0006, build rfa8); `packages/rerun` (headless board, the robot world in step, the CP-5a comparison); the editor keeps each run's seed and the learner's inputs and sends them with an entry; checked against a run in the browser.
  - [x] **CPT-2b2: reruns and results** (2026-12-05, #288): the competition service reruns each entry after answering; the organiser's device reruns what waits; the back-office switch; results kept with the entry, low confidence rules, "We are checking this run", organiser and appeal views; ADR-0025's consequences.
- [x] **CPT-3: leaderboards and official competitions** (§3): visibility, public pages, nickname hiding, team-name checks, back-office set-up. *(done 2026-12-04, #256)*
- [x] **CPT-4: real-robot events** (CP-7 to CP-10): offline judge app, two-judge rule, printable mats and judge sheets, safety pack. *(done 2026-12-04, #257)*
- [x] **CPT-5: results, certificates and appeals** (CP-11 to CP-13). *(done 2026-12-04, #258)*
- [x] **CPT-4b: event day** (spec §4.3a, CP-14 to CP-19): check-in, robot inspection, run schedule per table, on deck, big-screen display page (timer, leaderboard, schedule, award slides), venues without internet. *(done 2026-12-04, #259)*
- [x] **CPT-4c: match play** (§4.3b, CP-20 to CP-23): round-robin and knockout brackets with byes and seeding, referee scoring, live brackets, printable bracket sheets, sumo and soccer rules packs. *(done 2026-12-04, #260)*
- [x] **CPT-4d: judging and awards** (§4.3c, CP-24 to CP-28): judging sessions, private notes and team feedback, deliberation view, awards beyond placings with certificates, volunteer roles with 10-minute training before screens open. *(part 1: sessions, notes and feedback, deliberation, awards: 2026-12-04, #261; part 2: roles and training: 2026-12-04, #262)*
- [x] **CPT-4e: micro:bit timing gate** (§4.3d, CP-29 to CP-31): start and finish gates by radio to 1/100 s, a receiver micro:bit into the judge app over WebUSB, setup page in Electronics, stopwatch override, the "Build a race timer" lesson (`in_review`). *(2026-12-04, #264)*
- [x] **CPT-7: sponsors and prizes** (§4.6, CP-32 to CP-35): sponsor name, logo, line and link on competition and results pages (switch off), prizes delivered through schools or clubs with hand-over confirmation, sponsor report PDF, sponsor rules list, audit log. *(part 1: sponsors, prizes and hand-overs in the database and back office: 2026-12-04, #265; part 2: public pages, teachers' hand-over, sponsor report: 2026-12-04, #266)*
- [x] **CPT-6: statistics** (§4.5): competition measures in impact reporting, anonymous view counts, organiser statistics page. *(done 2026-12-04, #267)*
- [ ] ⏸ **Owner review**, then a pilot event. (Remote build challenges and sponsored competitions come later.)

### Event builder (spec `docs/specs/event-builder.md` v0.1, approved in principle 2026-12-06)
*Owner: event hosting fully configurable in the back office, from a library of event blocks; first outside template: ITU Robotics for Good 2026–27.*
- [x] **EV-a: blocks and templates** (EV-1, EV-2, EV-5, EV-6), ADR-0026: `packages/events`, `content/events/`, build checks; today's formats (timed run, showcase, robot matches, simulator challenge, season skills run, surprise maze day) as templates with the existing tests passing. ✅ 2026-12-06, #330 (nine blocks, six built-in templates compared with today's code and database; `template_id` and `template_version` on competitions, migration 0101)
- [x] **EV-b: template builder and dry run** (EV-3, EV-4, EV-31): back office Events → Templates, forms from block schemas, organiser vs locked settings, a dry run with generated teams before review, publishing through the review flow. ✅ 2026-12-06, #331 (competition managers only; forms from schemas, organiser ticks, seeded dry run with 24 teams, saving as a draft at the next version, review kind `event_template`, migration 0102; test plan B161)
- [x] **EV-c: registration, categories and consents** (EV-10 to EV-12, EV-30): guest teams (1–8 members, coach 18+), categories by birth year (oldest member), consents per participant, external organisers, names encrypted and deleted 12 months after the event; guest teams and external organisers behind the `guest_teams` legal switch. Part 1 ✅ 2026-12-06, #333 (blocks registration v2, categories, consents; migration 0103: tables, `guest_teams` switch, approval, names for the organiser only, 12-month deletion in the daily job); Part 2 ✅ 2026-12-06, #334 (certificate service routes, the organiser's guest panel, the coach's registration and consents page, site switch `guest_teams`); Part 3 ✅ 2026-12-06, #337 (event organisers as a new kind of organisation, verified before running events; templates published to organisers; guest teams approved only with every consent, owner rule 2026-12-06). Done 2026-12-06.
- [x] **EV-d: scoring blocks** (EV-17, EV-18, EV-23): round timer (reset keeps time and penalties), mission score sheet with points, bonuses and penalties per category, field set-up draw (mirrored on both halves); judge app screens and printed sheets.
  - [x] Part 1: the three blocks, their scoring, the builder's JSON field and the dry run (2026-12-06, #338)
  - [x] Part 2: the `robot_missions` format and Mission day template, counts checked and scored by the database, the referee's mission screen and the printed sheet (2026-12-06, #339)
- [x] **EV-e: running the event** (EV-13 to EV-16, EV-21, EV-22): accreditation badges per role, inspection checklists from the template, practice slots, paired halves with random balanced pairing and board rotation, qualifying ranking with tie-breakers, knockout by score (4/8/16, crossed, replayed ties, third place).
  - [x] Part 1: the six blocks, their logic (`eventday.ts`) and the dry run (2026-12-06, #340)
  - [x] Part 2a: the template's checklist checked by the database (migration 0108), badges to print, practice slots and round boards on the event-day screens (2026-12-06, #341)
  - [x] Part 2b: qualifying ranking with tie-breakers on the server, knockout by score (heats, replays, third place) and their screens (2026-12-06, #344)
- [ ] **EV-f: branding, certificates, awards and exports** (EV-24 to EV-27): branding pack (organiser and outside body's logos; "Runs on Robots For All"), certificates in the pack's design or off, places per category and extra awards, exports (team list, results, winners, judging panel, participation with gender) and the post-event report pack.
  - [x] Part 1a: the `branding` block, `awards` version 2 (place names, a limit per team) and `certificates` version 2 (ours, branding or off) with the dry run; the branding pack in the database (migration 0110: logos, outside body, a colour that must read on white) (2026-12-07, #346)
  - [x] Part 1b: the organiser's branding form and the branding on the event-day page, big screen and badges (2026-12-07, #348)
  - [x] Part 1c: the branding on printed sheets, and certificates in the pack's design or off (certificate service) (2026-12-07, #350)
  - [x] Part 2: exports (team list, results, winners, judging panel, participation with gender, at least 10 in a group) and the post-event report pack (2026-12-07, #352)
  - [ ] Part 3 (owner decision 2026-12-07): guest registration records each member's gender (required, female or male) beside name and birth year, and counts it in the exports; the winners' export carries guest members' names for the outside body (decrypted by the certificate service, never stored in the clear); every registration, class or guest, asks for the event's terms and conditions to be accepted, with the version recorded and checked by the server. Guest parts stay behind the `guest_teams` legal switch; the terms text comes from the planning chat.
    - [x] Part 3a: each guest member's gender (female or male, required; migration 0114, the certificate service and the coach's form), and approved guest teams and their members counted in the exports (2026-12-07, #361)
    - [x] Part 3b: approved guest teams join event day as teams (check-in only with every consent, inspection, scoring, ranking in their own category, places and awards per team; migration 0115) (2026-12-07, #PRNUMx)
    - [x] Part 3c: the winners' export carries guest members' names, decrypted by the certificate service for the organiser, only for members whose `names_to_outside_body` consent is recorded (migration 0116) (2026-12-07, #PRNUMy)
    - [x] Part 3d: event terms and conditions (owner decision 2026-12-07): one Robots For All event terms document, versioned in the back office and published by the owner after the lawyer; an outside organiser may add its own extra terms to its event, shown and accepted too; every registration records the version accepted and the server checks it. Asked only once a version is published, so today's competitions keep working; guests stay behind `guest_teams` (migration 0117, back office *Event terms*) (2026-12-07, #PRNUMz)
- [ ] **EV-g: the Robotics for Good 2026–27 template** (`content/events/rfg-2026-27/`) from the rulebook V11 and the Local Chapter Organizer guidelines: Junior and Senior by birth year, teams up to 8, inspection items, 2-minute rounds on paired halves, the mission sheet (Missions 1 and 2, per category), best-round ranking and tie-breakers, top 4/8/16 crossed knockout, awards, ITU branding, exports; note rulebook ambiguities (the Senior wrong-zone penalty); `in_review`.
- [ ] ⏸ **Owner review**, then a rehearsal event with an external organiser.

### Parent engagement (spec `docs/specs/parent-engagement.md` v0.2, approved 2026-11-30)

- [x] **PE-a: Try at home** (PE-1, PE-3): `## Try at home` and `home_question` in lessons, `/home/<lesson>/` pages, `content/home/questions.json`, back-office AI drafts; added to existing lessons, `in_review`. ✅ 2026-12-04, #274 (section, question, `/home/<lesson>/`, national questions; voice by the phone's speech engine; AI-draft button with the generation pipeline, spec §10)
- [x] **PE-b: in-app inbox and parent settings** (PE-7, PE-11): inbox with the *We did it* / *Not yet* / *Help* buttons and the how-to-help guide, opt-in step at enrolment and in the parent's account, consent per channel. ✅ 2026-12-04, #275 (spec §11; the choice of WhatsApp, SMS or email is behind the switch `parent_channels`, off until the lawyer signs off)
- [x] **PE-c: `apps/notify` and channels** (PE-8 to PE-10, PE-12, spec v0.3), ADR-0021: WhatsApp, SMS and email providers (fakes in tests); one-time sign-in codes move to it. **Official channels only** (PE-8a): WhatsApp Cloud API, no unofficial WhatsApp clients; a setting for Meta's test number (PE-8b) so the owner can run people checks before the entity is registered. ✅ 2026-12-04, #276 (spec §12; WhatsApp built and tested with a fake Meta API; SMS and email fall back until the owner chooses providers, ADR-0021 proposed; sign-in codes stay with Supabase's mailer until then)
- [x] **PE-d: weekly job and teacher controls** (PE-2, PE-4 to PE-6). ✅ 2026-12-04, #277 (spec §13; the recent lesson comes from answer sheets, Junior observations later; quiet hours fixed at 19:00–07:00 until PE-e)
- [x] **PE-e1: back office Communications → Channels, part 1** (PE-13, PE-14, PE-17): on/off, caps, budget, per-parent limit, quiet hours, cost dashboard, audit. ✅ 2026-12-04, #278 (spec §14; split from PE-e by Claude Code: templates and notices follow as PE-e2)
- [x] **PE-e2: templates and notices** (PE-15, PE-16, PE-17): templates per kind and language with Meta approval status, reviewed like content; notices to chosen groups of parents within the caps; audit. ✅ 2026-12-04, #279 (spec §15)
- [x] **PE-f1: parent badges** (PE-18, PE-18a; owner decisions 2026-12-05 in spec v0.10): the four badges, School terms in the back office, sharing, the child's page. ✅ 2026-12-05, #283 (spec §16)
- [x] **PE-f2: parent badge certificates** (PE-19): a printable certificate per badge with the name typed when it is made. ✅ 2026-12-05, #285 (spec §17)
- [x] **PE-f3: parent statistics** (PE-20): the counts into impact reporting. ✅ 2026-12-05, #286 (spec §18)
- [ ] ⏸ **Owner review**, then a pilot with one school's parents.

### Submissions and assessment (specs `docs/specs/submissions.md` v0.4 and `docs/specs/assessment.md` v0.7, approved 2026-11-30; queued together)

Owner decisions 2026-11-30: identity reuses M5 (no school key; a printed Learner ID that never signs in, Staff IDs); full names only on the printed record sheet and SA-SAMS capture sheet, drawn by the certificate service; photos first, video later; gender never in assessment.

- [x] **SUB-1: core submission kit** (2026-12-05, SUB-1a to SUB-1d below) (submissions S1): `evidence:` in lesson front matter (Zod, translations of shot names); Submit from the editor with version history and the simulator run check; guided photos (150 KB, EXIF removed, on-device face check and blur; detector under 1 MB compressed, loaded only with the camera, else stop and propose an alternative); notes prompts (off for Junior); answer-sheet code; per-learner outbox (ADR-0014); `apps/files` Worker on `/files/` with R2 (ADR-0023: storage on our domain, signed links, costs); 50 MB quota; teacher's class view and feedback buttons (FR-S14); counts to impact reporting (FR-S15); submit screen under 60 KB. Add the photo wording to the lawyer review in `docs/test-plan.md`.
  - *Split by Claude Code (2026-12-05):*
  - [x] **SUB-1a: evidence format, database and files service** (2026-12-05, #289): `evidence:` in lesson front matter and `shot_names` in translations; migration 0072 (submissions, items, feedback, quota, upload tickets, clean-up on deletion); `apps/files` on `/files/` with R2, file checks and signed links; ADR-0023; `docs/deploy.md` §12.
  - [x] **SUB-1b: hand in from the editor** (2026-12-05, #290): Submit with version history and the simulator run check, notes prompts (off for Junior), answer-sheet code, the per-learner outbox, storage shown; submit screen under 60 KB.
  - [x] **SUB-1c1: photos and the face check** (2026-12-05, #295): guided shots with the "Photograph the robot, not people" reminder, camera or gallery; shrunk to 1280 px and about 150 KB WebP, EXIF removed by redrawing; the on-device face check (owner decision 2026-12-05: MediaPipe BlazeFace back model, TensorFlow.js in WebAssembly, served from `/models/`, loaded only when a photo is added, cached for offline) and pixelated blur; `face_check` on each photo. Tried on real photos: no false positives, faces down to about 1/30 of the photo width; tiny faces can be missed (test plan B134).
  - [x] **SUB-1c2: the face blur switch and thumbnails** (2026-12-05, #296): the switch in the back office, *Photo face blur* (owners and super admins only, justification, audited, refused until the owner records the lawyer's sign-off of the photo wording); the hand-in screen reads it (default on) and the database refuses `face_check: off` while blur is on; photo thumbnails in the teacher's class view.
  - [x] **SUB-1d: teacher's class view and counts** (2026-12-05, #291): the class's submissions, feedback buttons and a short comment (FR-S14); counts to impact reporting (FR-S15). Photo thumbnails come with SUB-1c.
- [x] **ASM-1: Learner IDs and Staff IDs** (2026-12-05, #292) (assessment §4.6, §5.12): IDs with check character on every learner profile and staff account (migration and new profiles), printable class list with QR (nickname only); Principal and DH organisation roles.
- [x] **SUB-2: Collect mode** (2026-12-05, SUB-2a and SUB-2b below) (submissions S2): pick a learner or scan the Learner ID QR, photograph, attach the program, "built and working", next; team crediting; offline.
  - [x] **SUB-2a: Collect in the database** (2026-12-05, #297): `collect_hand_in` for a class's teacher or coach, for one learner or a team of up to 6 (each member credited, sees it and is counted), with the "built and working" tick; the teacher's phone uploads the files under the teacher's session against the first member's quota; the teacher's class view shows the tick. Split by Claude Code.
  - [x] **SUB-2b: the Collect screen** (2026-12-05, #298): from a class, pick a lesson; pick a learner (or several for a team) from the class list or scan their Learner ID QR (the phone's barcode reader where it has one, typing the ID otherwise); photos with the face check, the program from this phone's editor, "built and working", Next learner; the roster and the screen work offline and the teacher's outbox sends later.
- [x] **ASM-2: policy packs** (2026-12-05, ASM-2a and ASM-2b below) (§2, §4.3): `content/assessment-packs/` format and build checks; Gr 4–6 from CAPS Table 4-9 (60:40 pending); Gr 7–9 from `docs/caps-senior-codes.md` §Assessment: the 2025 revision (60:40, 8 tasks) as default and the 2024 edition (practical 70 / test 30 per term; CASS 40 : final exam 60 with mini practical tasks) as a stored alternative the pack can switch to; Foundation Phase linking Junior observations; rubric library (Annexure B, observation checklist, project rubric); back-office review flow for packs.
  - [x] **ASM-2a: pack format, packs and rubrics** (2026-12-05, #293): `content/assessment-packs/<phase>/<year>.json` checked in `packages/assess` (sources with confirmed/pending, term slots, year-mark weights as relative parts, the 7-level scale); Foundation (observation, Junior for R–2), Intermediate (Table 4-9, 60:40 pending) and Senior (2025 revision default, 2024 edition stored) for 2027; the rubric library (`rubrics/`, words in i18n: three Junior rubrics, coding practical, robotics project, pair programming, observation checklist).
  - [x] **ASM-2b: back-office review flow for packs** (2026-12-05, #294): packs and rubrics as a review kind (in_review → published with reviewed_by), and the pack and rubric screens. The withdrawn list waits until the site uses packs (ASM-3 onwards); a decision changes only a file's own top-level status lines, so confirming a pending rule always goes to a person on GitHub.
- **ASM-3: formal enrolment and opt-ins** (§5.11), in two parts:
  - [x] **ASM-3a: statement and the principal's choices** (2026-12-05, #300): `/school-statement/` from `docs/school-compliance-statement.md` v0.3 (i18n), the principal's panel on the account page (opt-in A, admission numbers, opt-in record, withdrawal, re-acceptance for a new version or year; migration 0078), behind the `formal_assessment` switch.
  - [x] **ASM-3b: the district's agreement** (2026-12-05, #302): the principal asks a district official by email (opt-in B, and C with parents told); `/district/#<link>` lists every school that asked that official to agree, decline or later withdraw (30 days, reminders at 7 and 21); the principal can turn B or C off; the plan carries the parent notice (migration 0080). The notify service queues the emails; they go once the email adapter is built (next item).
  - [ ] **Email through the owner's mailbox host (Domains)** (ADR-0021, PE-10): the SMTP adapter in `apps/notify/src/email.ts` (the owner sends the server, port, sender address and hourly limit; the password is a Worker secret), then a test email and a district email on staging. Parent emails use it within the hourly limit; a bulk sending service later if needed.
- **ASM-4: programme and tasks** (§5.2, §5.3), in two parts:
  - [x] **ASM-4a: programme, SMT approval and the school assessment plan** (2026-12-05, #301): the planner on a formal school's card fills each grade's slots from the pack (`/assessment-packs.json`) with a title and a week; submit, return with a note, approve by someone else on the SMT, acknowledge changes after approval; publish the plan (`/plan/` for learners and parents, a `plan` message in parents' inboxes; migration 0079).
  - [x] **ASM-4b1: tasks and pre-moderation** (§5.3, FR-T1, FR-T3, FR-T7; FR-T2 in part): a task per approved slot (CAPS codes, topic, marks or a rubric from the library, time, learner brief, staff-only memo, evidence asked for, resources, LoLT), submitted to the principal or a DH who didn't write it, approved (locked, the version kept) or returned with a note; changing an approved task starts a new version (migration 0081). Done 2026-12-05 (#303).
  - [x] **ASM-4b2: allocation and the learner's brief** (§5.3, FR-T4–T6, FR-T7): the school's staff publish an approved task's brief; a class's teacher gives it to the class (every learner or some, in pairs or groups of 2 to 6) with an opening and a due day; learners see it only once the brief is published and the opening day has come, always the last approved version, never the memo; per learner, the kind of attainment (the type only) and photos instead of written notes; the learner's School tasks with the evidence checklist (migration 0082). Split by Claude Code: printing and the rubric builder are 4b3. Done 2026-12-05 (#304).
  - [x] **ASM-4b3: printing and the rubric builder** (§5.3, FR-T1, FR-T2): a printable task for learners (brief, what to hand in, the rubric, a Learner ID line, no memo) and for staff (with the memo); the school's own rubrics and checklists, started from the library or blank, in the school's words, chosen in the task form and locked once a task using them is submitted (migration 0083). Done 2026-12-05 (#305).
- **SUB-3: assignment context** (submissions S3), in two parts (split by Claude Code):
  - [x] **SUB-3a: formal hand-ins in the database** (2026-12-05, #306): `hand_in_task` against an open allocation and the evidence asked of that learner (notes and answer-sheet codes only where asked, required items there, no more files than asked); camera-only photos and one program at upload; late against the server clock; no resubmission after the due date without a second opportunity (`reopen_task`: a reason type and a new due date, FR-M3); the class's teacher authenticates (`lock_hand_in`: every file in, locked, SHA-256 of every item kept; `hand_in_intact` checks it, FR-M2); formal work goes through a full quota (FR-S12); `task_hand_ins` for the teacher; the learner's tasks show their hand-in (migration 0084).
  - [x] **SUB-3b1: the teacher's hand-ins and the learner's status** (2026-12-05, #307): *Hand-ins* under each open task on the class card (on time, late or not yet, files in; *Authenticate* once every file is in; *Second opportunity* with a reason type and a new date); the learner's School tasks say *Not handed in yet*, *Handed in, on time* or *late*, *checked by your teacher*, and when a second opportunity is open.
  - [x] **SUB-3b2: handing in a school task** (2026-12-06, #308): *Hand in this task* on the learner's School tasks opens `/school-task/` with the evidence the task asks of that learner (the checklist; notes; the answer-sheet code; photos from the camera only, with the face check; the program from the editor draft of the task's lesson); offline through the outbox (`hand_in_task`; one the database refuses stays on the phone with its reason and is tried again); on time, late, closed after the due date, *checked by your teacher*; the task's lesson comes with the learner's tasks (migration 0085). Split by Claude Code: Collect for a task is 3b3.
  - [x] **SUB-3b3: Collect for a task** (FR-M7; 2026-12-06, #309): with formal assessment on, Collect offers the class's open school tasks next to the lessons; only the learners the task is for, no more photos than it asks for, the program only where asked, *built and working*; the teacher's outbox sends it to `collect_task` against the allocation (on time or late by when the teacher recorded it, against the group's latest due date; handing in again after the due date or over authenticated work needs a second opportunity; a refused one stays on the phone with the reason); the class's tasks name their lesson (migration 0086).
- **ASM-5: markbook** (§5.4, §5.5), in three parts (split by Claude Code):
  - [x] **ASM-5a: the calculation engine** (FR-C1–C3; 2026-12-06, #310): `packages/assess/src/calc.ts`, the same on the phone and the server: a task's % from marks, a rubric (levels 1–4) or a checklist; term and year marks from the pack's year-mark tree, an excused task re-weighted among its siblings (an excused examination leaves the mark from SBA), a missing one counted 0 with the exam eligibility flag, marks to date with what is pending; half-up rounding and the 7-point code with its description (translation keys); every band boundary of every pack tested.
  - [x] **ASM-5b: marks in the database** (FR-M1–M4; 2026-12-06, #311): `save_mark` per question (out of the task's total), rubric criterion (levels 1–4) or checklist criterion, the percentage worked out on the server as the engine does; only on authenticated evidence (a paper task with no hand-in can be marked); excused with a reason type, or missing; the Staff ID and time on every save and every earlier version kept; an offline save names the version it changes and never overwrites a newer one; `release_marks` only once every marked learner has feedback; `task_marks_for` for the class's staff and `my_marks` (released only) for the learner (migration 0087). Changes after sign-off (FR-M5) move to ASM-6 with the sign-off.
  - **ASM-5c: the offline markbook**, in two parts (split by Claude Code):
    - [x] **ASM-5c1: marking one task** (FR-M1–M4; 2026-12-06, #312): a *Markbook* under each open task in the class: every learner it is given to with their status; the learner's evidence beside the mark form (notes, answer-sheet code, the program opened in the editor with runs ✔, photos); marks per question, rubric level or checklist criterion with the engine's % as you type, or excused (reason type) or missing, with feedback; saved on the phone first and sent when online (a newer mark saved elsewhere is shown, never overwritten); *Release marks*; nicknames only (`task_marking`, migration 0088).
    - [x] **ASM-5c2: term and year marks** (FR-C1, FR-C2; 2026-12-06, #313): *Term and year marks* under the class's formal tasks: every learner's term marks and year mark to date from the engine on the phone (%, code and description), how many tasks are still to mark, excused and missing, and a flag when a missing task blocks the examination; kept on the phone from the last visit (`class_marks`, migration 0089; the packs JSON now carries the year-mark tree and the reporting scale).
- **ASM-6: records and people-only moderation** (§5.6, §5.7, §5.9, §5.10; with FR-M5, moved from ASM-5b), in five parts (split by Claude Code). Update M5 FR-22 references if wording changes.
  - [x] **ASM-6a: sign-off and changes after it** (FR-M5, FR-R2, FR-Q2's and FR-Q4's signature; 2026-12-06, #314): a DH or the principal signs off a class's marks for a task once every learner is marked, excused or missing, with a sign-in in the last 12 hours, their name typed as on their account (checked, not stored) and their Staff ID; after that the database refuses ordinary saves, and a teacher's change goes to the SMT with why; someone other than the one who asked approves or declines it, and both values are kept (migration 0090).
  - **ASM-6b: the record sheet and SA-SAMS capture sheet**, in three parts (split by Claude Code), behind the `named_records` legal switch (owner rule 2026-12-06):
    - [x] **ASM-6b1: legal switches** (2026-12-06, #315): the back office's *Legal switches* page: every feature that waits for the lawyer has a switch in the database, off until the owner records the lawyer's sign-off; off at any time; withdrawing the sign-off switches it off; audited (migration 0091). First switch: `named_records`.
    - [x] **ASM-6b2: the record sheet** (2026-12-06, #316): drawn by the certificate service with full names, only while `named_records` is on; prints logged; name-leak test extended.
    - [x] **ASM-6b3: admission numbers and the SA-SAMS capture sheet** (2026-12-06, #317): admission numbers kept under the name key, entered and printed only while `named_records` is on.
  - **ASM-6c: moderation by people**, in two parts (split by Claude Code; pre-moderation of tasks, the DH approving, was built with ASM-2):
    - [x] **ASM-6c1: moderation at school** (FR-Q2 without AI, FR-Q4; 2026-12-06, #318): a DH or the principal who doesn't teach the class chooses a sample of marked learners, sees each one's work and the teacher's mark, records their own mark in the moderation layer (never the teacher's marks), and signs a report with developmental feedback and an outcome (accept, adjust, re-mark); sign-off waits while a moderation is open or until the teacher confirms the changes (migration 0094).
    - [x] **ASM-6c2: moderators outside the school** (2026-12-06, #320): scoped, expiring links for cluster, district and provincial moderators, each moderating in their own layer, and the printable moderation pack (Learner IDs only), behind a `moderator_links` legal switch.
  - [x] **ASM-6d: the teacher file** (FR-F2, FR-F3; 2026-12-06, #321): teaching and assessment plans, tasks with memos and evidence requirements, results, intervention notes, pre-moderation and moderation reports of every layer, and the school's opt-in record, by Learner ID, kept on the phone and printed (or saved as PDF) from the browser offline; the named record sheet stays with the certificate service; the optional evidence appendix (photos and programs as MicroPython listings) needs a connection (migration 0096).
  - **ASM-6e: irregularities and retention**, in two parts (split by Claude Code):
    - [x] **ASM-6e1: the irregularity log** (FR-I1; 2026-12-06, #323): the class's teacher or the SMT records a possible irregularity on one learner's task as facts; the mark is held (hidden from the learner, no sign-off) until someone in the SMT other than whoever recorded it clears or confirms it with a recent sign-in; the log is for the principal and DHs only; the audit log keeps the kind and state, never the account (migration 0097).
    - [ ] **ASM-6e2: retention** (FR-X2): formal records and evidence kept 5 years while the account exists, then archived to the school (a download) and deleted; the dormancy deletion skips formal records still under retention. **Owner decision 2026-12-06: a parent's deletion request overrides retention** and deletes everything, as today; the school keeps what it printed. Behind a `formal_retention` legal switch until the lawyer confirms the dormancy part (see *Legal questions*).
- [ ] ⏸ **Volunteer DH review:** a test school runs a term end to end without AI (owner arranges the DH; add the people check to `docs/test-plan.md`).
- [ ] **ASM-7: reports** (§5.8): subject entries, parent and learner view, counts to impact reporting (never individual marks, never by gender below 10), cluster and district moderation packs (Learner IDs only).
- [ ] **SUB-4: AI checks** (submissions S4, assessment §6.4): code, photos and notes checked through the helper service under random IDs; informal "AI checked"; appeals; remote build challenges for competitions (unblocks competitions' "later" item).
- [ ] **ASM-8: AI first moderation** (§6.2, §6.3, §6.5): tasks and marking, calibration gate, agreement tracking, caps.
- [ ] **ASM-9: script scans** (opt-in C).
- [ ] **SUB-6: video** (submissions §3.3): capture with sound off by default, on-device face check, teacher-only viewing, never public or to AI, back-office switches (on for testing), monitoring, test-clip labels.
- [ ] ⏸ **Owner review**, then the pilot phase (assessment P1–P2) once the platform is complete. Submissions S5 (contributor share) waits for the project library spec; the video launch check comes before public launch.

### Live help sessions (spec `docs/specs/live-sessions.md` v0.7, approved 2026-11-27; Later milestone)

- [ ] ⏸ **LS-1: spike and ADR-0022** (spec §10.1): self-host LiveKit (or the best alternative) on a test server on our domain; one coach with 2 cameras and 3 quality levels from a laptop and a tablet; a learner choosing views; measure data per mode and coach upload; build both toggles early and run tests A–D (§4a). Stop for the owner to approve the media server and its hosting cost. The same server will carry Build together voice.
- [ ] **LS-2: session service** (§10.2): schedule, roles, tokens with permissions, waiting room, attendance, logs, observers.
- [ ] **LS-3: learner view** (§10.3): main and extra views, swap, Data saver, Audio + code only, hand raise, Q&A, flags.
- [ ] **LS-4: coach studio** (§10.4): sources bar, USB camera picker, layout control, moderation, co-host; laptop and tablet layouts.
- [ ] **LS-5: phone as camera** (§10.5): QR flow, `/live/cam/`, expiry, reconnect.
- [ ] **LS-6: live code sharing** (§10.6): program changes over the data channel, read-only editor, Copy to my programs, micro:bit state.
- [ ] **LS-7: safeguarding and back office** (§10.7): coach verification, reports queue, retention jobs, WhatsApp reminder opt-in.
- [ ] ⏸ **LS-8: pilot** with two coaches at two schools or clubs; test-plan rows completed.

### Build together (spec `docs/specs/build-together.md` v0.3, approved in principle 2026-12-02)

- [ ] **BT-A: rooms and co-editing** (§4.1, §4.2): `apps/rooms` Worker on `/rooms/` with a Durable Object per room (ADR-0024); rooms only inside a class, team, club group or family group (membership checked on every join; room QR codes expire in 10 minutes); driver and navigator with Ask for control (30 s); pointing; picture messages; Run together; reconnecting; teacher view and off switches, parent off switch; back-office switch and monitoring; impact counts.
- [ ] **BT-B: voice for adults and families** (§4.3; needs LS-1 and LS-2): push to talk through the live sessions media server (ADR-0022) with tokens from the rooms service, data warnings, caps, report; adults in one organisation, and a parent with their own child.
- [ ] **BT-C: voice for children** (§4.3, BT-18): class and team rooms only, teacher switches voice on per room, parent consent on file, listen-in with the 🔴 sign, report, time limits; all behind the **children's voice switch** in the back office, which starts off and can only be turned on by a platform admin who records the lawyer's confirmation (tick box, lawyer's name and firm, date, optional reference; audited); off works at once and the server refuses children's voice while it is off; changing the consent wording turns it off. Add the lawyer review to `docs/test-plan.md` as an owner action.

### Newsletter (spec `docs/specs/newsletter.md` v0.2, approved 2026-12-02)

- [ ] **NL-a: in-app News and subscriptions** (NL-0 to NL-3): News page and new-issue dot for everyone signed in, child edition for learners (no sponsor or shop), mute; email and WhatsApp for adults only, double opt-in, sections, language and channel, one-tap unsubscribe and suppression, `/newsletter/`, account settings.
- [ ] **NL-b: issue editor and sending** (NL-4, NL-7, NL-8; needs PE-c): blocks, preview at 360 px and in email, test send, two-person approval, scheduled sending through `apps/notify` with caps.
- [ ] **NL-c: draft from this month** (NL-5, NL-6, NL-11): facts plus AI wording (labelled until approved), results and rankings from confirmed public results only, sponsor slot (switch off).
- [ ] **NL-d: archive and statistics** (NL-9, NL-10): `/newsletter/<yyyy-mm>/`, offline, anonymous views, counts into impact reporting.

### Community project library (spec `docs/specs/project-library.md` v0.5, approved 2026-12-02; needs SUB-1)

- [ ] **PL-a: share and AI judge review** (PL-1 to PL-3, PL-9, PL-18 to PL-22; submissions S5): share flow, parent approval for under-18s, the AI judge (gate checks, checklist through the helper service, publish / changes requested / decline, stricter under-13 rules, reports hide at once and re-judge, one appeal, calibration gate on a 300-share test set before auto-publish can be switched on, kill switch, monthly accuracy sample, decision log), publish, withdraw. No human reviewer.
- [ ] **PL-b: project pages and search** (PL-4, PL-5): edge-cached project pages under 100 KB before photos, `/projects/` with the filter bar shared with `/lessons/`, "parts I have", offline and print.
- [ ] **PL-c: reactions, remix, featured** (PL-6 to PL-8): WhatsApp-style reactions (§4a: press and hold or 🙂, one emoji per person per project from 👍 ❤️ 💡 🤩 🛠️, change or remove, counts without names), no comments or messages, remix with credit and links both ways, featured shelf and badge.
- [ ] **PL-e: rewards** (§4a, PL-13 to PL-17): maker levels at 3, 7, 11, 16 and 21 published projects (Tinkerer, Builder, Maker, Engineer, Inventor) with bonus points; reaction points (👍 1, ❤️ 2, 💡 3, 🤩 4, 🛠️ 5) plus 8 for each published remix (automatic; weights as settings) with fairness rules and swapping-ring flags; maker points and titles (Spark, Trailblazer, Pioneer, Visionary, Legend; thresholds as settings); portal cards; top makers boards per grade band and no-fee schools per season; certificates and notices; statistics into impact reporting.
- [ ] **PL-d: project to lesson, translations, statistics** (PL-10 to PL-12), kit link (switch off).

### Python pathway (spec `docs/specs/python-pathway.md` v0.1, approved 2026-12-02)

- [ ] **PY-a: format and editor modes** (PY-1 to PY-3): `track: python`, `stage`, Python starter programs, per-stage editor modes, code keyboard bar, autocomplete; no Pyodide.
- [ ] **PY-b: errors and checks** (PY-4, PY-5): syntax check before running, friendly messages for 20 common errors (i18n), lesson checks in the simulator.
- [ ] **PY-c: lessons and certificate** (PY-6 to PY-10): 16 lessons (`in_review`), stage badges, *Python with micro:bit* certificate, class progress, helper rule (no full solutions in stages 3–4).

### Digital electronics lab (spec `docs/specs/electronics-lab.md` v0.1, approved 2026-12-02)

- [ ] **EL-a: `packages/circuit`**: model, DC solver (modified nodal analysis, simple diode model), safe part list capped at 6 V, tests against worked examples.
- [ ] **EL-b: breadboard view** (EL-1, EL-2, EL-5, EL-8): lab page and embedded lab, tap-to-place and tap-to-wire, feedback and safe failures with one-tap undo.
- [ ] **EL-c: diagram view, meter, micro:bit** (EL-3, EL-6, EL-7).
- [ ] **EL-d: save, print wiring, challenges, evidence** (EL-9, EL-10).
- [ ] **EL-e: 10 lab lessons** (EL-11, `in_review`), links from Electronics topics and maps; lab under 120 KB (EL-12).

### Kit store (spec `docs/specs/kit-store.md` v0.2; money values are settings, nothing waits for the funding model)

- [ ] **KS-a: kits, store pages, quotes, switch** (KS-1, KS-2, KS-9, KS-10): kits from catalogue parts, adult-only store pages and cart, quote PDFs, store switch off by default.
- [ ] **KS-b: payments** (KS-3, KS-4): `apps/shop` on `/shop/` with a provider-neutral hosted-checkout interface and a test adapter (provider chosen later), signed webhooks (ADR-0025), My orders, invoices, EFT and purchase orders.
- [ ] **KS-d: sponsor a kit** (KS-6, KS-8): school requests, sponsors, delivery confirmations, statistics.
- [ ] ⏸ **Owner review and lawyer check** of the checkout wording before the store switch goes on.

### CAPS reference (spec `docs/specs/caps-reference.md` v0.3, approved 2026-11-28; Senior Phase gazetted 2026-11-29)

- [ ] **CR-a:** reference format; `content/caps/foundation.json` from `docs/caps-foundation-codes.md`; `senior.json` from `docs/caps-senior-codes.md` (gazetted: C/R/D codes with per-grade summaries and terms); `intermediate.json` from `docs/caps-intermediate-senior-codes.md` (Grades 4–6, status draft, production go-live check); shared checker; Junior uses it (CR-1, CR-2).
- [ ] **CR-b:** `caps` on lessons, projects, topics, missions and stories, with build checks and the update report (CR-3, CR-6).
- [ ] **CR-c:** back-office code picker and AI-suggested codes, plus a batch run to tag existing lessons (CR-5).
- [ ] **CR-d:** teachers' reference page and CAPS filter (CR-4). ⏸ Owner review.
- [ ] **CR-e: Senior Phase gap check** (`docs/caps-senior-codes.md`, Tables 2-8 and 2-9). List in `docs/test-plan.md` or a build note which Grade 7–9 micro:bit blocks and parts our editor, on-screen micro:bit and simulator don't yet cover (for example sound level, logo touch, PIR, moisture, relay, NeoPixel; radio is covered by the On-screen radio section), and queue small fixes as notes for the planning chat. No new features in this item.
- [x] **Gazetted Grades 7–9 CAPS** uploaded by the owner and turned into `docs/caps-senior-codes.md` (2026-11-29).
- [ ] ⏸ **Before go-live:** the owner uploads the gazetted Grades 4–6 CAPS; the planning chat updates the list; then update the data.

### Last: kit store stock and fulfilment

- [ ] ⏸ **Owner chooses the stock model** (owner, 2026-12-03: decided almost last, unless it becomes a blocker; the rest of the kit store doesn't wait for it): a fulfilment partner (recommended: no warehouse) or own stock; KS-c follows that choice.
- [ ] **KS-c: fulfilment** (KS-5, KS-7): partner hand-off (CSV by email), tracking, refunds and returns.

## Done

- [x] Machines step 1: format, library, three topics (2026-11-28, #142)
- [x] Machines step 2: Parts in this robot, cards, filters (2026-11-28, #144)
- [x] Junior step 3: CAPS ways of moving, repeat under the card, CAPS tags (2026-11-28, #146)

## Notes from the build

*(Claude Code adds dated notes here when a build changes the plan.)*

- **2026-12-04, owner decision (competitions CP-8):** one judge is enough, since venues often have only one. A second judge is asked for, not required: one judge's score stands, two are averaged with big differences going to a head judge, and official events can turn the second judge off (migration 0060, spec v0.18).
- **2026-11-28, J-8a waited:** the owner chose to rewrite the six Grade R–2 lessons around robots and digital concepts (spec step 8: R.1–R.5, D.1–D.9), which needed the CAPS code list (now `docs/caps-foundation-codes.md`). J-4 was built first, with the owner's go-ahead.
- **2026-11-28, J-4:** the Junior page is at 39.8 KB of its 40 KB budget.
- **2026-11-28, owner decision:** teacher tools (J-7) go on a page of their own, so the Junior page stays within 40 KB. J-5 and J-6 add to the Junior page itself: watch the budget there.
- **2026-11-28, owner decision:** the Junior page's budget goes from 40 KB to 45 KB (CI and spec NFR). J-8a's three missions took it to 40.2 KB, after leaving out planning facts and server-only words.
- **2026-11-28, live check on `main`:** the Deploy job's "On-screen micro:bit works on the live site" step fails after every merge because Cloudflare Web Analytics injects its beacon script, which our CSP blocks and the tests count as a third-party request. Fix: switch Web Analytics off (Parked: owner setup). Owner, 2026-11-28: skip for now; merges carry on.
- **2026-11-29, JS-1:** Stories have their own page, `/code/junior/stories/` (41 KB of a new 60 KB CI budget, S-9), linked from the top of Junior. Scenes and characters are JSON files of SVG paths in `content/junior/stories/`, checked at build. The saved-story format (`Story`: scene and cast, each with start square, looks and card row) is in `packages/sim/src/stories.ts`; JS-2 adds the Retell fields (strip, CAPS, grades, term) and the props. Until JS-4, "Speak" plays the character's ready-made sound with a speech bubble, and story characters start on set squares (no dragging).
- **2026-11-29, JS-2:** Retell stories are `content/junior/stories/<id>.json` (with `order.json`); scenes name squares as `places` (waterhole, flowers, bus stop) and props are `stories/props/` (ball, bin, litter, seed; litter and seeds are picked up). The strip is checked in order, a picture counting at the same moment as the one before or later, so some stories need Wait cards (lost ball, robot tidies, say no). Each story's file holds a solution that the build plays in every scene and a `best` (2 stars at best, 1 otherwise). Story 3 uses the Girl (the child chooses her looks) and its bus stop is on the same square in the neighbourhood, city and village, so one telling fits all three; story 6 can be told in the city or the classroom.
- **2026-11-29, JS-3:** saved stories live in the phone's local storage (`rfa-stories-saved`), one shelf per learner signed in on the tab (`currentLearner`) and one for free play. Signing out doesn't delete them; JS-4 deletes recorded sounds on sign-out, as the spec asks.
- **2026-11-29, JS-4:** owner decisions: no natural-voice switch for adults (they get a cartoon voice too), and the voices consent is given at enrolment (all three forms) and changed in the parent's account. Recordings are kept per owner in IndexedDB (`rfa-story-voices`), not per story. The Stories page needs the microphone, so `_headers` allows `microphone=(self)` there only. Lawyer review of the wording: test plan B71.
- **2026-11-29, JS-5:** sets are stored per class (`class_story_sets`, migration 0033); a parent's sets go on their family group, which is a class. A learner's phone asks `my_story_sets` with their own session and remembers the answer offline. Also fixed in this PR (JS-4): a very quick tap on Stop now still records 0.4 s, so the phone no longer says it can't record.
- **2026-11-28, J-8a:** built on #143's format, with the six lessons rewritten around R.1–R.5 and D codes. A build check now rejects CAPS codes that are N/A in an item's grades (lessons and missions). #143 is superseded and can be closed.

## Owner actions (not for Claude Code)

*(Things only the owner can do. The planning chat keeps this list current.)*

- **Reviews on the drafts preview** (https://drafts.robot-for-all.pages.dev): each ⏸ in the queue as it comes (stories, reports and teacher courses approved 2026-12-03/04).
- **Documents:** the gazetted Intermediate Phase CAPS before go-live (Senior Phase Section 4 received 2026-12-03).
- **Register the entity**; then SACE provider approval (email provider@sace.org.za with the teacher PD spec's questions) and WhatsApp Business.
- **Lawyer:** everything is gathered in `docs/legal/lawyer-review.md` (test plan B94), with the current wording and the questions; whatever the lawyer recommends, Claude Code changes. It covers: automated publishing of children's projects by the AI judge (project library §4b); voices consent, privacy page, gender question, parent opt-in wording, photo wording (submissions), school compliance statement, children's live voice (Build together, then record the confirmation in the back office to turn the switch on).
- **Cloudflare and GitHub:** `ACCESS_AUD` / `ACCESS_TEAM`, `GITHUB_APP_LOGIN`, Web Analytics off, rulesets, redirects, `drafts.robotsforall.org.za`, robotsforall.co.za as the shop.
- **Meta test setup (now):** create the Meta developer account and WhatsApp Cloud API app; choose the 5 test recipients (you, a teacher, three pilot parents; hard to change later). Official channels only (owner, 2026-12-04).
- **Providers:** choose WhatsApp, SMS and email providers and caps; a payment provider (PayFast, Yoco or Ozow) for the kit store, later; the store is built provider-neutral.
- **Own email provider:** set up our own email on `robotsforall.org.za` (owner, 2026-12-04): mailboxes such as info@ and privacy@ (the Information Officer's address in the privacy notice), and the sending domain with SPF, DKIM and DMARC so account and parent emails come from our own domain.
- **Kit designs** (`docs/kit-design-rules.md`): confirm the rhino's slots and folds are your own (until then its cut file stays out of the pack); decide on design registration (within 6 months of first public release) and run a CIPC trade mark search for "Robots For All" (both in the lawyer pack §3.1); decide when and how schools may use the kit designs; replace board prices with AliExpress or Alibaba prices in rand.
- **Open source or closed (open core)** (brainstorm 2026-12-06): decide whether the front end (site, simulator, blocks, UI, translations) is open source and the back end (back office, Workers, AI prompts and judge, event builder admin, impact reporting, migrations) stays closed. First decide the priority: wide adoption and funder appeal (some funders favour fully open digital public goods), or protecting the commercial side (robotsforall.co.za). Then pick the front-end licence (Apache-2.0 with a trade-mark policy suggested; AGPL or MPL-2.0 the alternatives), licences for lessons, kit designs and brand, and a contributor agreement. Consequences: split the repo (shared packages move to the open side), and an offline box or licensed install for schools without internet. After the decision the planning chat writes an ADR, adds the licensing to the lawyer pack and queues the repo split.
- **Brand files** (done 2026-12-07, #355: the owner's v1.1 pack is in `brand/`; the map is `icons.json`): add the marketing chat's packs to the repo: logo files to `brand/logo/`, the layout reference (`RFA_app_layouts_v1.1.png` and its HTML page) to `brand/layouts/`, and the 17 petrol Lucide SVGs with the map to `brand/icons/`. BRAND-2 uses them.
- **Kit store:** choose the stock model (fulfilment partner or own stock) almost last, unless it becomes a blocker.
- **People:** a volunteer Departmental Head for the assessment test term; pilot schools and clubs; two coaches for the live sessions pilot; judges for a pilot competition.

## Parked (planning chat; not for Claude Code yet)

- Extension folder format: after the front office is complete (CLAUDE.md §4).
- **Funding model (last, blocks nothing):** project doc `funding-model_v0.1`; the owner's four open questions. Every money value in the specs (kit margins, sponsor slots, prizes, AI above a free cap) is a back-office setting, so no build step waits for it.

### Design reference (owner, 2026-12-07)

- [ ] ⏸ **New home layouts**: the learner home and back-office home layouts and icons in `docs/design/reference/` are kept for reference only. Don't build them until the planning chat sends a spec.
