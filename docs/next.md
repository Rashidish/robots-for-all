# Next: the build queue

> Kept by the **planning chat** (Claude on claude.ai, with the owner). Worked by **Claude Code**.
> Owner's standing message to Claude Code: *"Pull main and do the next item in docs/next.md."*

## How this file works

- **The planning chat** brainstorms with the owner, writes or updates the spec in `docs/specs/`, then adds items here in order. It changes only specs, this file and other planning docs, never code.
- **Claude Code** pulls `main`, takes the **first unticked item**, reads CLAUDE.md and the spec it names, builds it (one PR per item, CI green, merge), then:
  - ticks the item here (`[x]`, date, PR number) in the same PR;
  - marks the step *(built)* in the spec's work plan;
  - if the build had to change the plan, adds a dated note under **Notes from the build**.
- An item marked ⏸ is a stop **for its own section only** (Junior, Machines, stories, CAPS…). Claude Code finishes the items before it, then moves on to the next section's first unticked item. It comes back to the section when the planning chat ticks the stop after the owner approves. If every remaining section is at a stop, it waits.
- Anything only a person can check goes into `docs/test-plan.md`, as CLAUDE.md §9.10 says.
- If an item is unclear or touches money, children's data or safety, stop and ask the owner (CLAUDE.md §9.9).

## Queue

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
- [ ] **J-7: teacher tools** (FR-15, FR-16):
  - a mission planner by grade, term and CAPS code;
  - a printable observation checklist (nicknames only) and the Annexure B rubrics;
  - teacher observations recorded with M5 records, offline-first, with no automatic marks;
  - pairs mode on the big screen.
- [ ] ⏸ **Owner review of Junior** (missions, lessons and teacher tools) before anything further on Junior.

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
- [x] **Owner reviewed the Machines content and approved all of it** (2026-11-29).
- [ ] **M-5: publish the approved Machines topics.**
  - Set `status: published` and `reviewed_by: Rashid Ishmail` on all 18 topics in `content/machines/` (gear train, rack and pinion, ring gear, crank, cam, lever, linkage, pulley, wheel and axle, bushing, collar, thrust washer, bearing, spring, damper, flywheel, pin and key, threaded fastener).
  - The three gear topic lessons (`p1-idler-01`, `p1-rack-01`, `p1-ringgear-01`) also count as reviewed: set `reviewed_by: Rashid Ishmail` and `status: in_review`. They stay unpublished until someone builds them from the printed lesson (`build_tested_by`, test plan A-checks), as for every lesson.
  - In `docs/test-plan.md` B61, record the owner's content review (2026-11-29). The hands-on stand-in build tests stay open.

### Junior stories (spec `docs/specs/junior-stories.md` v0.2, approved 2026-11-28)

- [x] **Owner approved the stories spec** (2026-11-28). If you already have stories work, push it first as a **draft PR** (don't merge it), describe it in the PR, and adapt JS-1 to reuse it.
- [ ] **JS-1: scenes and characters.** Content format, 6 scenes (city, neighbourhood, village, bush, garden, classroom), 12 characters as SVG, a card row per character, ▶ (S-1, S-2, S-7).
- [ ] **JS-2: Retell and the eight stories.** Picture strips, checking, stars (S-3).
- [ ] **JS-3: Make your own**, saved on the device (S-4).
- [ ] **JS-4: voices.**
  - Recording up to 5 s with the microphone released straight after.
  - Six cartoon filters (Giant, Mouse, Robot, Bee, Boy, Girl), applied **before** storage.
  - No natural voice for children; adults can switch theirs on or off.
  - Deletion on sign-out of a shared device.
  - The consent wording in spec §5: an optional tick at enrolment and in the parent's account; without it, ready-made sounds only (S-6).
  - Add a people check to `docs/test-plan.md`: a lawyer reviews the voice consent wording (it doesn't block the build).
- [ ] **JS-5: sets.** Teachers and parents set stories (S-5).
- [ ] **JS-6: big screen, offline, size and accessibility pass** (S-8, S-9).
- [ ] ⏸ **Owner review of stories.**

### CAPS reference (spec `docs/specs/caps-reference.md` v0.2, approved 2026-11-28)

- [ ] **CR-a:** reference format; `content/caps/foundation.json` from `docs/caps-foundation-codes.md`; `intermediate.json` and `senior.json` from `docs/caps-intermediate-senior-codes.md` (status draft, production go-live check); shared checker; Junior uses it (CR-1, CR-2).
- [ ] **CR-b:** `caps` on lessons, projects, topics, missions and stories, with build checks and the update report (CR-3, CR-6).
- [ ] **CR-c:** back-office code picker and AI-suggested codes, plus a batch run to tag existing lessons (CR-5).
- [ ] **CR-d:** teachers' reference page and CAPS filter (CR-4). ⏸ Owner review.
- [ ] ⏸ **Before go-live:** the owner uploads the gazetted Grades 4–6 and 7–9 CAPS; the planning chat updates the lists; then update the data.

## Done

- [x] Machines step 1: format, library, three topics (2026-11-28, #142)
- [x] Machines step 2: Parts in this robot, cards, filters (2026-11-28, #144)
- [x] Junior step 3: CAPS ways of moving, repeat under the card, CAPS tags (2026-11-28, #146)

## Notes from the build

*(Claude Code adds dated notes here when a build changes the plan.)*

- **2026-11-28, J-8a waited:** the owner chose to rewrite the six Grade R–2 lessons around robots and digital concepts (spec step 8: R.1–R.5, D.1–D.9), which needed the CAPS code list (now `docs/caps-foundation-codes.md`). J-4 was built first, with the owner's go-ahead.
- **2026-11-28, J-4:** the Junior page is at 39.8 KB of its 40 KB budget.
- **2026-11-28, owner decision:** teacher tools (J-7) go on a page of their own, so the Junior page stays within 40 KB. J-5 and J-6 add to the Junior page itself: watch the budget there.
- **2026-11-28, owner decision:** the Junior page's budget goes from 40 KB to 45 KB (CI and spec NFR). J-8a's three missions took it to 40.2 KB, after leaving out planning facts and server-only words.
- **2026-11-28, live check on `main`:** the Deploy job's "On-screen micro:bit works on the live site" step fails after every merge because Cloudflare Web Analytics injects its beacon script, which our CSP blocks and the tests count as a third-party request. Fix: switch Web Analytics off (Parked: owner setup). Owner, 2026-11-28: skip for now; merges carry on.
- **2026-11-28, J-8a:** built on #143's format, with the six lessons rewritten around R.1–R.5 and D codes. A build check now rejects CAPS codes that are N/A in an item's grades (lessons and missions). #143 is superseded and can be closed.

## Parked (planning chat; not for Claude Code yet)

- Funding model: project doc `funding-model_v0.1`; owner's four questions open.
- Extension folder format: after the front office is complete (CLAUDE.md §4).
- Owner setup in Cloudflare and GitHub: `ACCESS_AUD` / `ACCESS_TEAM`, `GITHUB_APP_LOGIN`, Web Analytics off, rulesets, redirects.
