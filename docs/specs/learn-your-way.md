# Spec: Learn your way (For School and For You)

> **Version:** 0.18 · **Date:** 2026-12-23 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-18, planning chat)
> Builds on: lesson format (CLAUDE.md §6), access and profile (`docs/specs/access-and-profile.md`), Junior tab (`docs/specs/junior-tab.md`), robot parts next (kit lists, `content/parts`), badges (`content/badges`), foundations programmes (`docs/specs/foundations.md`), modules (`docs/specs/modules.md`), impact reporting (`docs/specs/impact-reporting.md`).

## 1. Purpose

The site is organised around school: lessons are found by grade, with CAPS on every lesson. Parents, families, clubs, community centres and adult beginners don't follow grades and shouldn't have to pick "Grade 5" to start. **Learn your way** gives two clearly labelled ways into the same lessons: **For School** (by grade, with CAPS) and **For You** (by level, interest and time, at your own pace). No lesson is written twice.

## 2. Owner decisions (2026-12-18)

1. Two ways to find lessons, side by side, as two big buttons: **For School** and **For You**.
2. Levels, a start quiz, interest and kit filters, learning paths with badges, a learning style setting, and family and club projects.

## 3. The two ways in

| ID | Requirement |
|---|---|
| LW-1 | **Two big buttons** on the Lessons page, side by side at 360 px, each with a picture (a classroom; a family or club) and a short line under the label: **For School**, *By grade, with CAPS*; **For You**, *By level, interest and time, at your own pace*. Shown in full on the first visit. |
| LW-2 | **The switch:** after the first choice, a two-part switch at the top of the Lessons page (*For School \| For You*) moves between them in one tap. The choice is remembered on the device, and on the profile when signed in. |
| LW-3 | **Defaults:** learners in a school class open on *For School*; parents, families, clubs, community centres, foundations' non-school centres and adults open on *For You*; signed-out visitors see both buttons until they choose. Teachers see both (many also run clubs). |
| LW-4 | **Same lessons, two arrangements:** every published lesson appears in both. *For School* shows grade and the CAPS badge, grouped by grade and term. *For You* shows level, time, cost and what you need, grouped by level, path and interest. Search finds a lesson in either view. |
| LW-5 | **Junior** gets the same pair in simpler form on the Junior tab: *Grade R–2* and *Ages 5–8*. |
| LW-6 | **School-only parts stay in school:** CAPS codes, the markbook and formal assessment are shown only in *For School* or in a school class; *For You* never asks for a grade. |

## 4. Levels

| ID | Requirement |
|---|---|
| LW-7 | **Five levels:** **Explorer** (first steps, cardboard, unplugged), **Builder** (mechanisms, simple electronics, blocks), **Maker** (sensors, motors, real robots), **Innovator** (AI, IoT, bigger projects), **Entrepreneur** (product ideas, pitching your robot). Each with a picture and one line, no grades or ages shown. |
| LW-8 | **Every lesson has a level, worked out at build** from its grades, phase and prerequisites by one checked rule; an optional `level` in front matter overrides it (reviewed like other fields). The build report lists each lesson's level so reviewers can spot odd ones. |
| LW-9 | **Level badges:** finishing the lessons a level needs earns its badge (Explorer, Builder…); badges and certificates in *For You* show the level, never a grade. |

## 5. Where should I start?

| ID | Requirement |
|---|---|
| LW-10 | **A 30-second picture quiz** on *For You*: the learner's age band (not grade); built or coded before (never, a little, yes); what you have (cardboard only, phone only, micro:bit, motor board). It suggests a level and a first project or path. No answers are stored except the suggested level and the kit choice on the profile (or on the device when signed out). |
| LW-11 | **Test out:** adults and older learners can take a short check (3–5 questions, as lesson `checks`) to start at a higher level. |

## 6. Finding a lesson in For You

| ID | Requirement |
|---|---|
| LW-12 | **Filters:** interest (animals, games, music, helping at home, cars and transport, space, nature), time (15 minutes, one lesson, a weekend project), what you have (from the parts catalogue: cardboard only, phone only, micro:bit, motor board), cost (free, under R50, under R200, from the lesson's catalogue total). Filters combine; the chosen kit is remembered. |
| LW-13 | **Interest and time are lesson data:** `interests` and a time band come from front matter (interests chosen from a checked list; time from `duration_minutes`), so editors tag lessons without code. |

## 7. Learning paths

| ID | Requirement |
|---|---|
| LW-14 | **Paths** are short ordered lists of lesson ids leading to something to show (for example *Build a robot pet in 6 sessions*, *From cardboard to coding*, *My first AI robot*), stored in `content/paths/<id>/path.json` (level, interests, kit, lesson list, badge) with words in `content/i18n`; checked at build (every lesson exists and is published), reviewed and withdrawn in the back office like other content. |
| LW-15 | **Each path has its own badge** and a progress bar; finishing a path counts towards its level badge. |
| LW-16 | **Club leaders, parents and community centres pick a path** for their group instead of a grade (as foundations build programmes); the group sees the path's next lesson first. |

## 7a. The research project path (LW-RP, draft for review)

*Owner, 2026-12-23 (queue item LW-RP). Drafted by Claude Code from the queue line; §7a is a draft until the planning chat answers the questions below. Nothing here is built.*

A learning path for **Grades 6–12** that takes learners through a science-fair research project, so they arrive at a school science fair (event builder EV-86 to EV-93) expo-ready. It uses the path format of LW-14 (`content/paths/research-project/path.json`) over new lessons in the normal lesson format, so it shows in *For School* and *For You* alike.

| ID | Requirement |
|---|---|
| LW-21 | **Four project types**, chosen at the first lesson and kept on the learner's device only: *scientific investigation*, *engineering or computer science*, *social sciences*, *mathematics*. Each lesson's steps have a short part per type where the work differs (for example a hypothesis and variables for an investigation, a design brief and test plan for engineering, a question and survey plan for social sciences, a conjecture and proof attempt for mathematics). |
| LW-22 | **Six lessons, in order:** (1) *Choosing an idea* (a question you can test, safe and cheap, with the display safety checklist of EV-93 read early), (2) *The research plan*, (3) *The project journal* (dated entries, kept as you go), (4) *The report and abstract* (abstract at most 250 words, as EV-89), (5) *The poster* (what goes on a display board, no brand names, EV-93), (6) *The interview* (explaining your project to a judge in 10 minutes, EV-93). Each lesson keeps the PRIMM headings: *Predict* (what makes a good one?), *Run* (read a worked example project, made up), *Investigate* (what the example did well against the rubric), *Modify* (improve a weak example), *Make* (your own). |
| LW-23 | **Fill-in templates:** each lesson has a one-page printable template (research plan, journal page, abstract, poster layout, interview card), as lesson `templates`, translated like other sheets. Learners hand in their filled template through the submission kit as **notes** (typed) or **photos** of the paper (face check and blur as for every photo); no new evidence kind. |
| LW-24 | **Rubric checks:** each lesson's `assessment` items ("I can …") follow the default project rubric's criteria (EV-88: introduction, method, results and discussion, limitations and conclusion, originality and creativity, communication including the interview), so the path prepares for what judges score; lessons 2, 4 and 6 have before-and-after `checks`. |
| LW-25 | **Content rules as for every lesson:** AI-drafted, `status: in_review`, published only after review (CLAUDE.md §8); `build_tested_by` here means a teacher or learner worked through the lesson from the print. CAPS codes only where they fit (`content/caps` covers Grades R–9; Grades 10–12 have none); every lesson has `history` (one fact about a famous investigation). |
| LW-26 | **Safety and ethics in the lessons themselves:** no living animals, chemicals beyond kitchen ones with an adult, mains, fire or sharp tools without an adult (lesson `safety`); social sciences projects ask only adults or classmates with the teacher's permission, never collect names, ages or contact details, and keep answers on paper or the learner's device; the *Choosing an idea* lesson says when a permission letter or ethics clearance is needed (EV-89) and that the teacher decides. |
| LW-27 | **Path and badge:** `research-project` (level worked out by LW-8, interests from the checked list, kit `cardboard`), a `lessons_all` badge *Expo ready* drafted for review, and the path at the top of its level in *For You* (LW-14, LW-15). |

**Questions for the planning chat (before LW-RP1 is built)**
1. *Lesson shape:* is PRIMM as in LW-22 right for research skills, or should research lessons have their own steps (as Junior has Predict, Run, Try, Make)?
2. *Phase and level:* the lessons have no mechanism or board. Proposed: phase 3 (Integrate), `mechanism: research`, `level: innovator` set by hand (the rule would make them Builder). Or Entrepreneur?
3. *Grades 10–12:* lessons may name grades up to 12 but CAPS Coding and Robotics stops at Grade 9. Show them in *For School* under Grades 10–12 with no CAPS badge, or in *For You* only for those grades?
4. *Project type on the device only (LW-21):* enough, or should a teacher see each learner's type (a profile fact, so a privacy note)?
5. *Social sciences surveys (LW-26):* learners collecting other people's answers is new personal data handling, even on paper. Is LW-26's rule enough, or does it need the lawyer (a line under *Legal questions*)?
6. *Templates:* one shared set for all four types with a short part each, or a set per type (four times the sheets to translate)?

**Threat and privacy notes:** no new data on the server; the project type stays on the device; handed-in templates follow the submission kit's rules (name checks on notes, face check on photos); survey answers never enter the platform.

**Acceptance (when built):** the path page lists six lessons with the *Expo ready* badge; each lesson passes the lesson checks (PRIMM headings, `assessment` 3–5 "I can" items, at least one safety note); the six templates print on A4; a learner hands in a photo of the filled research plan from lesson 2; a path naming a missing lesson fails the build (LW-14).

**Work plan:** LW-RP1 the six lessons, templates and the path (draft, in review); LW-RP2 the badge and translations of the template words.

## 8. Learning style, families and clubs

| ID | Requirement |
|---|---|
| LW-17 | **Learning style setting** on each profile: *I follow school grades* or *I learn at my own pace*; it sets the default view (LW-3) and can be changed at any time. A learner in a school class can still use *For You* at home. |
| LW-18 | **Family projects:** some lessons and paths are marked for families, with two roles in the same build: a younger role (decorate, press the buttons, test) and an older role (wire, code, measure); shown together on the lesson page. |
| LW-19 | **Clubs set an age range, not a grade;** progress, badges and certificates for clubs and families show levels and paths. |

## 9. Reports

| ID | Requirement |
|---|---|
| LW-20 | **Impact reporting** counts learners and lessons by view (*For School*, *For You*), level, path and kind of organisation (clubs, families, adults), groups under 10 hidden, so we can show learning outside schools. |

## 10. Threat and privacy notes

- The start quiz asks an age band, never a birth date or grade; only the suggested level and kit are kept.
- No new personal data; the learning style and kit choice are settings, not profile facts.
- *For You* never shows CAPS marks or formal assessment, so school records don't leak into home use.

## 11. Acceptance criteria

1. A first-time visitor opening Lessons at 360 px sees *For School* and *For You* side by side, each with its line; after choosing *For You*, the switch shows at the top and the choice is remembered after a reload.
2. A learner in a school class opens on *For School*; a parent with no school opens on *For You*.
3. The same lesson appears in both views: with grade and CAPS in one, with level, time, cost and kit in the other.
4. The start quiz with *age 9–12, never built, cardboard only* suggests Explorer and a cardboard path.
5. Filtering *phone only* and *15 minutes* shows only lessons that need no board and take 15 minutes or less.
6. Finishing every lesson in a path awards its badge; the club's certificate shows the level, not a grade.
7. A path naming a lesson that doesn't exist fails the build.

## 12. Work plan (queued in `docs/next.md`)

- LW-a: the two buttons and the switch, defaults, levels worked out at build, the *For You* view with level grouping, Junior's pair (LW-1 to LW-8, LW-17).
- LW-b: the start quiz and test out, filters, `interests` in front matter (LW-10 to LW-13).
- LW-c: learning paths with badges, level badges, paths for groups, family projects, clubs by age range, reports (LW-9, LW-14 to LW-16, LW-18 to LW-20).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-18 | First draft from the planning chat (owner, 2026-12-18) |
| 0.2 | 2026-12-19 | LW-a1 built: the level rule (`apps/web/src/lessons/levels.ts`): Junior Explorer; AI or Integrate Innovator; Control Maker with a motor board, else Builder; Build Explorer for a first lesson up to Grade 6, else Builder; Entrepreneur only by hand. The build log lists each lesson's level (Claude Code) |
| 0.3 | 2026-12-19 | LW-a2 built: the two buttons and the switch on the Lessons page, *For You* by level with time, cost and what you need; until the first choice the page shows For School's list under the two buttons (Claude Code) |
| 0.4 | 2026-12-19 | LW-a3 built: the way kept on the profile (migration 0310, `lesson_way_settings`, a setting only) and the defaults of LW-3 from who is signed in; teachers are a school's staff (Claude Code) |
| 0.5 | 2026-12-19 | LW-a4 built: Junior's pair on the Junior tab's Build page (*Grade R–2* by grade, *Ages 5–8* one list with no grade), the same choice as the Lessons page (Claude Code) |
| 0.6 | 2026-12-19 | LW-a3b built: *How I learn* on the account page and the learner's own page, the same setting as the Lessons page's switch (Claude Code) |
| 0.7 | 2026-12-19 | LW-b1 built: For You's filters (interest, time, what I have, cost) and `interests` in front matter. What you need: a motor board or a micro:bit from `hardware`, else a phone when the lesson opens a program, else cardboard; less kit fits more. Cost from the catalogue total with stand-ins (Claude Code) |
| 0.8 | 2026-12-19 | LW-b2 built: the start quiz. Rule: ages 5 to 8 or never built: Explorer; a little: Builder; yes with cardboard or a phone: Builder, with a micro:bit: Maker, with a motor board: Innovator from 13 (else Maker). The first lesson is the first at that level (or the nearest below) that fits the kit. Level and kit kept (migration 0311) (Claude Code) |
| 0.9 | 2026-12-19 | LW-b3 built: test out from a level's lesson `checks` (up to five, one per lesson in turn; 80% to pass; only levels with 3+ questions). Today only Builder has enough (Claude Code) |
| 0.10 | 2026-12-19 | LW-c1 built: path format and checks, paths at the top of their level in For You, the path page; a path hides while any of its lessons is off. `badge` comes with LW-c2 (Claude Code) |
| 0.11 | 2026-12-19 | LW-c1b built: Content → Learning paths in the back office (review with its own checklist, no build test, migration 0312) and paths on the withdrawn list (Claude Code) |
| 0.12 | 2026-12-19 | LW-c2a built: `badge` in path.json (a `lessons_all` badge with exactly the path's lessons), rule `level_done` (lessons done at a level: a path's lessons count towards its level's badge), three path badges and four level badges drafted for review (Claude Code) |
| 0.13 | 2026-12-19 | LW-c2b built: the path page's progress bar (done and next, from the learner's answer sheet records, offline from the badge wall's copy). Certificates never showed a grade; level badges name their level (Claude Code) |
| 0.14 | 2026-12-19 | LW-c3 built: a club leader, a parent with a family group or a foundation centre picks a path for a group on the account page (`classes.path_id`, migration 0313; school classes keep grades, refused by the database too); the group's learners see the path's next lesson first on their page, with how many are done, offline from what the phone kept (Claude Code) |
| 0.15 | 2026-12-19 | LW-c4a built: `family` in lesson front matter (a younger and an older role, one to four jobs each; translations job for job, English shown until translated), the *Build it as a family* box on the lesson page, a *Family project* tag in For You and on family paths (`family: true` in path.json: every lesson needs roles). Roles drafted for the six *robot pet* lessons, which makes that path a family path (Claude Code) |
| 0.17 | 2026-12-20 | LW-c5 built: four monthly measures in the back office's report builder (migration 0316): people by way into lessons, starting level, learners on group paths by kind of organisation, and lessons recorded by way and kind of organisation; groups under the minimum size hidden. Lessons by level are read per lesson, as a lesson's level is worked out at build (Claude Code) |
| 0.16 | 2026-12-19 | LW-c4b built: clubs and family groups set an age range (5 to 99) instead of a grade band (`classes.age_from`/`age_to`, `set_class_ages`, migration 0314; refused for school classes), shown as *Ages 9 to 12*; their progress grid filters by level as well as phase. Badges and certificates already show levels and paths (Claude Code) |
| 0.18 | 2026-12-23 | §7a drafted: the research project path (LW-RP, LW-21 to LW-27) with six questions for the planning chat; nothing built (Claude Code) |
