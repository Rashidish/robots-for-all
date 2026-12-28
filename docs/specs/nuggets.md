# Spec: Nuggets, the Mpho and Bona coding adventure, and the wall of fame

> **Version:** 0.1 · **Date:** 2026-12-26 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-26, planning chat)
> Builds on: the block editor and Python view (M3), the simulator and robot worlds (M4, `content/worlds`), program checks (Python pathway PY-b2), the AI helper (M6, five questions per lesson), Junior (`docs/specs/junior.md`), competitions (`docs/specs/competitions.md`), Build together, the community project library (review rules), badges, impact reporting, newsletter, modules.

> **Built:** NG-a (2026-12-26): `content/nuggets/<id>/nugget.json` (simulator Nuggets first: world, other maps, checks, block budget, band, CAPS), checked at build (`apps/web/src/nuggets`); `/nuggets/` and `/nuggets/<id>/`; the three goals in the code editor, kept on the phone; the `nuggets` site switch and module (migration 0512), off until the first Nuggets are reviewed. Results stay on the phone until NG-d and NG-e send them.
>
> **Built:** NG-b1 (2026-12-27): chapters in `content/nuggets/chapters/<id>.json` (band, the Nuggets in order, the *Build it* lesson at the end, review), checked at build with the Nuggets (each in one chapter at most, of the chapter's band, published only with published Nuggets and a published *Build it* lesson for its grades; words `nugget_chapter_<id>_title` and `_setting`); `/nuggets/adventure/<id>/` shows the path with numbered stops (placeholder art, NG-20), the stars from this phone, the first level without three stars marked *Next*, and the *Build it* bonus. NG-10's "locked levels" are built as never locked (NG-5 and acceptance 3): the order is a suggestion only. The Grades 3–4 chapter *The waterhole* has its first seven levels (in review): drive to the gate, back to the nest, turn the corner, zigzag (left and right turns), square dance, triangle and there and back (repeat), each with a world and a wider map, and a test that runs a reference program on the simulator for every map within the short star. The other levels and the chapter badge are NG-b2.
>
> **Built:** NG-b2a (2026-12-27): *The waterhole* has its 15 levels (in review). The eight after the first seven: stepping stones (drive, stop and wait, three times in a repeat), back into the shade (reverse), the S-bend (right, then left), U-turn at the river, the big square (longer sides, left turns), up the stairs (a four-move step in repeat 3), around the pond (six sides, 60° turns) and the last level, *To the waterhole!* (the gate, a turn, two steps and the waterhole). Each has its world and a wider map (`content/worlds/waterhole-stones` to `waterhole-finale`, in review, in the compete Worker's list); the unit test runs a reference program for each on both maps within its short star. The chapter badge is NG-b2b.

> **Built:** NG-c1 (2026-12-27): *The reserve* (`content/nuggets/chapters/reserve.json`, Grades 5–6, in review), its first six levels: *Stop at the fence* (a whisker), *Wait at the road* (a line sensor), *Bump and turn* (`if … else` in `forever`), *Follow the track* (two line sensors), *Count the posts* (a variable) and *Fix the tracker* (a fix-it level: it starts from a tracker that steers the wrong way). Each has a world and a wider map, where a timed program fails and a sensor program works. Every level's reference program runs as a learner's would, blocks to MicroPython on the simulator firmware, and must reach the goal on every map within the short star; doing nothing and the fix-it start must not (`apps/web/src/nuggets/firmware.test.ts`, in CI's firmware step). *Build it*: *Bump maze* (`p2-maze-01`). The rest of the chapter and its badge are NG-c2.

> **Built:** NG-c2 (2026-12-27): the reserve's other nine levels, to fifteen: *Stop at the camp* (`and`), *Turn right* (`or`), *Cross two roads* (`while`), *Fix the counter* (fix-it: it counts one post many times), *Four corners* (counting turns), *Track to the fence*, *Left, right, left* (a variable remembers the next turn), *Fix the patrol* (fix-it: it stops a corner early) and the last level, *The ranger's round*, on three maps (follow a track, count the posts across it, stop at the third). Every one is checked on the firmware like the first six. The chapter badge *Reserve Ranger* (`content/badges/reserve.json`, in review) lights up on the phone once every level works.
> **Built:** NG-b2b (2026-12-27): a badge rule kind `chapter_done` names a chapter (checked at build against the chapters on the site); *Waterhole Explorer* (`content/badges/waterhole`, in review, a picture without words) is the waterhole's. The chapter page shows it under the path, dimmed with *Get every level working* until every level has at least one star on this phone, then lit with *You earned this badge on this phone!*. Like the stars (NG-2), it stays on the phone: the certificate service never awards it from lesson records, and it reaches the badge wall once Nugget results go to the server (NG-d, NG-e). Never a gate (NG-5).
>
> **Built:** NG-c4 (2026-12-27): Bona's tip in the Nugget panel (NG-13). When a typed program has a mistake that stops it before it runs, or a run stops on a MicroPython error, the panel shows the editor's plain-words message (python-pathway PY-4) with its line number, under *Bona's tip*. It goes once the program is put right. The words come from the reviewed list in `content/i18n` (`code_err_*`); no AI call.
>
> **Built:** NG-c3 (2026-12-27): *The night patrol* (`content/nuggets/chapters/night.json`), the Grades 7–9 chapter: 15 levels in typed Python (in review). Every level opens in the editor's Python view (its `start.rfa.json` has a `python` text) and *Back to blocks* is still there; the chapter check fails the build if a Grades 7–9 chapter lists a level that doesn't start in typed Python (NG-12). The levels bring in, in order: `while` loops, button A as an event, functions (with and without parameters), `if/elif/else`, `and` and `or`, a counting variable, a list of turns, `for … in range`; three fix-it levels start from broken code. The boss level, *The night ranger's round*, must pass on three maps. The 31 worlds keep the reserve's shapes under their own ids. Each level's reference program is the MicroPython a learner types, run on the simulator firmware in CI (with button A pressed at set times where the level waits for it), within the short star's line count; no starting program reaches the goal. Badge: *Night Ranger*. Build it: *Robot moves in Python* (`p2-python-04`).

> **Built:** NG-g1 (2026-12-27): replay (NG-16). **This week's Nugget** on `/nuggets/`: one level for everyone in the country, picked on the phone from the Nuggets in the build (any but the teachers'), turning over at midnight on Monday South African time (UTC+2), so it works offline and changes without a new build. Every phone on the same build gets the same one; it moves around the list each week and visits every level. **Timed mode** in the editor's Nugget panel: *Time me* starts a clock, which stops when the program works on the Nugget's own map; the time and the best time show, and the best stays on the phone (`rfa-nugget-times`). The three goals are kept as they are. No boards yet: times reach the wall with NG-e.

> **Built:** NG-g3 (2026-12-27): team levels (NG-17). A Nugget marked `"team": true` is for two: the list shows *For two* beside it, and its page says how (one drives and puts the blocks in, one navigates and reads the map, swap after each try). Where Build together is on (accounts, as in the editor), its page has a second start, *Start as a team in Build together*, which opens the level in the editor with the Build together panel; the room's own roles, voice and consent rules apply, nothing new. Without accounts the note stays, for two on one phone. The chapters' boss levels (*To the waterhole!*, *The ranger's round*, *The night ranger's round*) are marked for two.

> **Built:** NG-g2a (2026-12-27): pathfinding with the map given in the program (NG-14). Owner decision 2026-12-27: the robot isn't given a new sensor; the map comes in the program. A Nugget with `"given_map": true` uses maze courses only, and its starting program (typed Python) has a line `MAZE = []`. Just before each run on screen, the editor writes the maze shown into that line, one string per row: `#` a wall, `.` open, `S` the start (top left) and `F` the finish (bottom right), squares two characters apart (`apps/web/src/nuggets/given-map.ts`). The learner's own program isn't changed, and the line keeps its number, so error lines still match. Because the map changes with the maze, a route typed by hand fails on the other maps; the third star needs a real search. A maze course now opens at its own maze number and size (the learner can still type another), and the map follows whatever maze is on screen. The level *Find the way* (Advanced) runs on three new mazes (*The maze at dawn*, 4 × 4; *at dusk* and *by moonlight*, 5 × 5). Its starting program gives one-square and quarter-turn moves, timed for the simulator. A breadth-first reference program reaches the finish on all three on the firmware (`firmware.test.ts`) and in the browser; with the map left empty it doesn't. Exploring a maze with sensors (no map) is NG-g2c; sorting, the AI Lab tie-in and the real board are NG-g2b.

> **Built:** NG-g2b1 (2026-12-28): sorting with the posts given in the program (NG-14). A Nugget with `"given_posts": true` uses sorting worlds only: a row of posts (areas) that the world's goal visits in an order and then stops in, every post once. Each post gets a number worked out from that order (steps of ten, with a little added so they don't simply count), drawn in the middle of the post, and the starting program (typed Python) has a line `POSTS = []` that the editor fills with the numbers, left to right, just before each run on screen (`apps/web/src/nuggets/given-posts.ts`); the learner's own program isn't changed. Because the order changes from row to row, a route typed by hand fails on the other maps. Each world's clock is just longer than the shortest drive, so stopping at every post back and forth without sorting finishes too late. *Line up the posts* (Advanced, four posts: *by the river*, *by the dam*, *by the hill*) gives `go_to(post)`, which drives only the gap to the next post. *Six posts before dark* (six posts: *at dawn*, *at noon*, *at dusk*) starts with a working but slow `visit(post)` that drives back to the start after each post, so the learner makes it efficient. A reference program reaches the goal on all six rows on the firmware (`firmware.test.ts`) and in the browser. Counting the comparisons of the learner's own sort is NG-g2b2; the AI Lab tie-in, the real board and the chapter itself are NG-g2b3 to NG-g2b5.

> **Built:** NG-g2b2 (2026-12-28): how efficient each sorting method is (NG-14). *Fewer looks* (Advanced, posts given, three rows of seven posts: *by the fire*, *by the baobab*, *by the gate*, in review) gives `look(i, j)`, the only way the program is meant to compare two posts, and every look takes Mpho 0.6 s. Each row's clock is the shortest drive plus 14 looks and a little more. Looking at every pair (the starting program, 21 looks) or inserting each post from the end of a sorted list (18 looks or more on these rows) runs out of time; inserting it by halves (at most 14 looks for seven posts) gets there on every row, on the firmware (`firmware.test.ts`). Counting is by time, so a program that skips `look()` and reads `POSTS` straight away isn't stopped: the stars are the learner's own on this phone (NG-2), and the goal and Bona's tip say to use `look()`.

> **Built:** NG-g2b4a (2026-12-28): the bonus on a real board (NG-14, NG-15, NG-5). Every Nugget opened in the code editor has a box *Bonus: on a real Mpho*: choose micro:bit as the board, then *Send to micro:bit* or download the .hex. The program that goes to the board is the one run on screen: for a level that gives the map or the posts, the maze or the numbers on screen are written into its MAZE or POSTS line on the way (`apps/web/src/nuggets/board.ts`), and the box says to lay out the same maze (one square for each move) or the same numbered posts on the floor. Mpho's moves are timed for the screen, so the box says to change the number in `sleep()` until a real move matches. *Mpho did it* is the learner's own say, kept on this phone (`rfa-nugget-board`), and never opens or closes anything. The Pico and ESP32 versions of Mpho need a robot profile for those boards and `rfa_robot` for MicroPython's `machine` (NG-g2b4b); the bonus's own badge comes with them.

> **Built:** NG-g2b5 (2026-12-28): the Advanced chapter *From dawn to dusk* (`content/nuggets/chapters/dawn-to-dusk.json`, in review, for clubs, older learners and adults): *Find the way* (a maze given in `MAZE`), *Line up the posts*, *Six posts before dark* and *Fewer looks* (posts given in `POSTS`), in that order. *Build it*: *A maze solver in Python* (`p3-python-01`). The chapter grows as NG-g2b3 and NG-g2b4 add levels; its badge comes with them.

> **Built:** NG-i1 (2026-12-27): Nuggets in the electronics lab (NG-1). A Nugget with `"tool": "lab"` names a starting circuit in `content/circuits` that has a goal (electronics lab EL-10), and the build fails if the circuit is missing, has no goal or (for a published Nugget) is not published. Its page has the lab on it with that circuit and its challenge, in place of the editor's start. The three goals read for a circuit (NG-3): it works (every check of the circuit's goal met), it's short (no more than the Nugget's wires) and the lab shows no warnings; they are kept on the phone with the other Nuggets' stars and shown in the list with *In the electronics lab*. Five levels (in review) from the Grades 4–6 lab lessons' circuits: *Light it safely*, *Press to ring*, *Fan on and off*, *Two lights shine* and *Light wakes the LED*, each tested to start unmet and reach three stars with its lesson's fix. Machines, Cyber, AI Lab and course Nuggets are NG-i2 and NG-i3.

> **Built:** NG-i2a (2026-12-27): Nuggets in Machines (NG-1). A Nugget with `"tool": "machines"` names a Machines topic and one of its Try it challenges (machines TI-10 to TI-13); the build fails if the challenge is in no Try it, is in another topic, or (for a published Nugget) its Try it isn't published. Its page's start opens the topic with the challenge at its first target, the same link a teacher shares with a class (TI-10), so the Try it works as it always does. The three goals are the Try it's own stars (TI-12): solved, within the challenge's slider changes, and with the prediction right; they are read from the stars Try it keeps on the phone, so nothing new is stored. The list shows *In Machines*. Five levels (in review): *Keep the follower still*, *A lighter push*, *Gears the same way*, *Slow and strong* and *A long push*. Cyber and AI Lab are NG-i2b.

> **Built:** NG-i2b (2026-12-27): Nuggets in Cyber and AI Lab (NG-1). Their topics have no questions of their own, so (owner, 2026-12-27) each Nugget brings a short new quiz: `"tool": "cyber"` or `"tool": "ai"` names a topic and gives 2–3 questions (how many choices, which is right); the questions and choices are words in `content/i18n` (`nugget_<id>_q_one`, `…_q_one_choice_two`), reviewed with the Nugget. The build fails on a missing topic or word, an answer that isn't a choice, or a published quiz on an unpublished topic. The quiz is played on the Nugget page, with *Read the topic first* (the AI Lab link only where AI Lab is on). The three goals (NG-3): every answer right; right at the first go on this phone; right again after *Mix it up* puts the choices in a new order. Results are kept with the other Nuggets' on the phone. Four levels (in review): *Spot the fake giveaway*, *A friend asks for a code*, *When to check AI* and *Teach it shapes*.

> **Built:** NG-i3 (2026-12-28): teacher course Nuggets (NG-8). A Nugget with `"tool": "course"` is the same short quiz as Cyber and AI Lab, about one course module (`content/courses/modules/<id>`), for the `teachers` band only (and a `teachers` quiz must be a course one). Its questions are new practice questions: the build fails if one is a question teachers are marked on (any module's check or any course's final-check bank, compared without capitals or marks), so those answers stay unseen. Its page says it is practice only and counts towards no SACE PD points until SACE confirms, and links to read the module in the first course shown that lists it; a published course Nugget needs a published course listing its module. Teachers get done ticks, not stars (NG-3). Four levels (in review): *Plan a cardboard build*, *Predict before you run*, *Keep the Lookout safe* and *Check the helper*.

> **Built:** NG-d1 (2026-12-28): Nugget tries on the server (NG-2, NG-6; migration 0536, public). When a learner is signed in on the phone, each run of a Nugget (in the editor, the lab or a quiz) is also counted in that learner's own tally on the phone, apart from the phone's stars, which anyone sharing the phone earns; it waits there and is sent with the learner's own session when there is a connection (from the Nugget page, the editor and *Me*). Only the Nugget, the running total of tries and which of its three goals were reached: no program, no times. `record_nugget_tries` keeps the most tries and every goal reached (a repeat or late send changes nothing), only with the parent's *record* consent and while `nuggets` is on for the learner; read by the learner, the parent and the class's staff. `nuggets_class_stuck(class)` gives the class's teachers and coaches, per Nugget, how many tried and finished, the median tries and the goal most often not yet reached (each learner's first unreached goal; a tie goes to the earlier goal), counts only; a Nugget fewer than 10 of the class tried gives only "fewer than 10". Machines Nuggets aren't counted: their Try it keeps stars, not tries (TI-14). The console page is NG-d2, the impact counts NG-d3.

> **Built:** NG-d2 (2026-12-28): *Where my class is stuck* (NG-6) in each class of the teacher's and coach's console (*Your account*, while Nuggets are on the site): per Nugget the class played while signed in, its title, how many tried, how many got it working and the median tries, and *Most are stuck at:* the goal most of them haven't reached yet in that Nugget's own words (the simulator's, the lab's or the quiz's), or *Everyone who tried reached every goal*. A Nugget fewer than 10 of the class tried shows only *Fewer than 10 tried*. Counts only, never a name. The titles and goals come from `/nuggets-class.json`, in the site's first language.

> **Built:** NG-d3 (2026-12-28): Nugget counts in impact reporting (NG-40, migration 0537). The nightly stats add `nugget_learners`: per month and per Nugget (Item), learners who played it while signed in that month (Kind *tried*), and of those how many got it working (*working*) and reached every goal (*every goal*), with the usual learner splits (grade, so grade band, province, gender and the rest), read in the report builder with the minimum group of 10. Not yet: per chapter, most improved and weekly Nugget players (NG-d3b): the server doesn't know a Nugget's chapter or this week's Nugget (both worked out from the site's build), and "most improved" needs a definition.

## 1. Purpose

Owner (2026-12-26): learners need a game-like way to practise coding, like a coding adventure, with enough levels and depth for everyone (learners alone, classes, clubs, adults) and a wall of fame where everyone can race to the top. It must give good impact data and stories for newsletters.

Two parts:

1. **Nuggets**: short challenges (2–5 minutes) with one goal and an automatic check, used across the platform (simulator, electronics lab, Machines *Try it*, Cyber, AI Lab, Python, Junior, teacher courses) and for every audience, not only learners.
2. **The Mpho and Bona coding adventure**: the first use of Nuggets. **Mpho** is a cardboard rhino that learners code; **Bona** is his oxpecker friend who rides on his back and gives tips. Chapters are set in South African places (the waterhole, the night patrol, the reserve).

## 2. User journeys

- **Learner on their own (Grade 3+, no class or club):** opens *Adventure* → the chapter map → plays level 1 → earns stars → sees their place on the national board for their grade band.
- **Learner in a class:** the same, plus the class board; the teacher sees where the class is stuck.
- **Grade 7+ learner:** types Python from the start (blocks available to opt in), meets fix-it levels and harder maps.
- **Club or older learner, adult:** the Advanced chapter (pathfinding, algorithms, AI Lab, real robots); adults get done ticks and their own boards, and may skip to Python at level 1.
- **Teacher or coach:** builds a level or Nugget for the class (reviewed before others can play it), sees the *Where my class is stuck* view, runs team levels in Build together.
- **Parent:** sees the child's stars and badges; can turn off the child's nickname on public boards; says yes or no if a newsletter story wants to name the child's nickname.
- **Funder or newsletter reader:** sees counts (how many played, how many reached three stars) and, with each parent's yes, a story about a top nickname.

## 3. Requirements

### 3.1 Nuggets

| ID | Requirement |
|---|---|
| NG-1 | **A Nugget** is a file in `content/nuggets/<id>/nugget.json`, checked at build: the tool it opens (simulator world, lab circuit, Machines topic, Cyber topic, AI Lab trainer, Python editor, Junior mission, course module), one goal, the check (reusing existing checks: `program_checks`, world goals, lab checks, quiz answers), a fixed Bona tip, grade band or audience, and CAPS codes where they fit. Words live in `content/i18n`. |
| NG-2 | **Offline:** a Nugget works offline after first load; results sync when the connection returns (M5 offline sync). |
| NG-3 | **Rewards:** children earn 1–3 stars (works; short; works on any map or changed input). Adults get a done tick and the same three goals shown as ticks. |
| NG-4 | **Bona's tip** is fixed text in each Nugget. **Ask Bona** opens the AI helper only where it is already allowed (adults; children on lesson pages with a parent's consent) and counts against the five questions per lesson. Nothing else from the helper is shown. |
| NG-5 | **Never blocked:** no Nugget, star or bonus step ever stops a learner moving on. "Build it" and "Run on micro:bit" steps are bonuses with their own badge, never gates. |
| NG-6 | **Where my class is stuck:** the teacher's and coach's console shows, per Nugget, how many tried, how many finished, the median tries, and the most common failing check, counts only for groups under 10 shown as "fewer than 10". |
| NG-7 | **Nugget builder** (teachers and coaches, Lane C/D): make a Nugget from a template (pick the tool, set the goal and check, write the tip); it is playable by the maker's own class at once and needs our review (the project library review rules) before anyone else sees it. |
| NG-8 | **Teacher course Nuggets** count towards SACE PD points only once SACE confirms; until then they show as practice (teacher PD spec). |

### 3.2 The adventure

| ID | Requirement |
|---|---|
| NG-10 | **Chapter map:** each chapter is a path of about 15 levels with stars; done, current and locked levels; a *Build it* bonus stop at the end. Chapters live in `content/nuggets/chapters/<id>.json` (ordered Nugget ids, grade band, setting, badge). |
| NG-11 | **Four chapters at launch (about 60 levels):** Grades 3–4 (move, turn, repeat), Grades 5–6 (loops, `if` with sensors, simple variables; Python view read-only under the blocks), Grades 7–9 (the night patrol: typed Python, functions, lists, `while`, `if/elif/else`, events, fix-it levels), Advanced (clubs, older learners, adults). **One new chapter each school term** after launch. |
| NG-12 | **Grade 7+:** typed Python first; *Show blocks* available without losing stars; stars for working, short and works-on-any-map; at least one **fix-it level** per chapter (start from broken code, Investigate in PRIMM); a boss level that must pass on three maps. |
| NG-13 | **Bona translates errors:** Python and block errors become a plain-English tip from a reviewed list (e.g. a missing colon after `def`), with the line number. No AI call is needed for this. |
| NG-14 | **Advanced chapter:** pathfinding on a map Mpho hasn't seen (breadth-first search), sorting and how efficient each method is, an AI Lab tie-in (train a small model on the device, e.g. torch or moonlight, and use it in code; behind the AI Lab switches), and the same program on the micro:bit or ESP32 version of Mpho (controller profiles; bonus). |
| NG-15 | **Same calls everywhere:** levels use the robot calls of ADR-0008 (`robot.forward()` etc.), so a level's program runs on a real micro:bit as MicroPython (*Run on micro:bit*, bonus). |
| NG-16 | **Replay:** each level keeps its three goals, an optional timed mode, and a **weekly Nugget**, the same for everyone in the country. |
| NG-17 | **Team levels:** levels marked for two play in Build together (driver and navigator), with its existing voice and consent rules. |
| NG-18 | **Community levels:** learners and adults may make levels in *Design your own level*; they go through the community project library's review (AI judge and publish rules) before others can play them. |
| NG-19 | **Junior chapter (later):** Mpho and Bona with picture blocks only, no Python, for Grades R–2, linked to the Junior story *Rhino finds the water*. |
| NG-20 | **Art:** Mpho and Bona come from RaF Marketing, in `docs/brand.md` style; placeholders until then. Pictures carry no words. Our own look; nothing copied from other coding games. |
| NG-21 | **Mobile:** every screen works at 360 px with touch; the grid and code fit without sideways scrolling; first load within the lesson budget (CLAUDE.md §9.6). |

### 3.3 Wall of fame

| ID | Requirement |
|---|---|
| NG-30 | **National boards by grade band** (the main boards): Grades 3–4, 5–6, 7–9 and Advanced, seen by everyone in that band whether in a school, a club or alone. **Adults have their own boards**; children and adults are never on the same board and a child never sees an adult's nickname. |
| NG-31 | **Class and club boards** as extras for those who belong to one; the teacher or coach chooses who sees them (as competitions do). |
| NG-32 | **Time views:** this week (the weekly Nugget), this term, all time. |
| NG-33 | **Ways onto the wall:** most stars, shortest solutions, most improved this term, best community level (reviewed). |
| NG-34 | **Team board:** classes and clubs by average stars per member (groups of 10 or more only). |
| NG-35 | **What a board shows:** place, nickname, grade band, the measure; and "your place". Each board shows the top 10 plus your place, never a long list of the bottom. No names, photos, schools, towns or ages beside a child. |
| NG-36 | **Checked nicknames:** a child's nickname is picked from a word list (e.g. *Swift Rhino 42*) or passes the automatic safety check (`packages/safety`) so it can't be a real name, a school, a place or a phone number. |
| NG-37 | **Parents decide:** children appear on national boards by default; a parent can switch that off at any time (the child then still plays and sees their own place, shown to no one else). |
| NG-38 | **Small boards:** a board with fewer than 10 people shows no ranks, only "taking part". |
| NG-39 | **Switches:** the wall is its own module (`nuggets_wall`) with an on/off switch in the back office; national boards with children's nicknames sit behind the legal switch `nuggets_national_wall` (off until the lawyer signs off, lawyer review §3.21). Class and club boards work without it. The server checks both. |

### 3.4 Impact and stories

| ID | Requirement |
|---|---|
| NG-40 | **Impact counts** (impact reporting, groups of 10 or more): learners who played per chapter and grade band, levels finished, share reaching three stars, most improved, weekly Nugget players; by province only where groups allow. |
| NG-41 | **Newsletter stories** may name a nickname (e.g. "Swift Rhino 42 topped Grade 5–6 nationally") only after that child's parent says yes **for that story**; an adult's nickname with the adult's own yes. Otherwise stories use counts only. |

### 3.5 Switches and modules

| ID | Requirement |
|---|---|
| NG-50 | Modules: `nuggets` (Nuggets in tools), `adventure` (the chapters), `nuggets_wall`, `nuggets_builder`; each with a site switch. Core learning stays free (CLAUDE.md §2.6): the adventure is never sold; the first 5 levels are playable without registering. |

## 4. Acceptance criteria

1. A learner with no class plays a level offline, earns stars, and sees their place on the national board for their band once online (when the switches are on).
2. A Grade 7 level accepts typed Python, translates a missing colon into Bona's tip, and passes only when the check passes on all its maps.
3. No star, bonus or *Build it* step ever stops the next level from opening (test).
4. A child never appears on an adult board, nor an adult on a child's board (test).
5. With `nuggets_national_wall` off, the server refuses national board reads that include children's nicknames (test).
6. A parent's switch-off removes the child from every public board at the next read (test).
7. A nickname that is a real-looking name, school or phone number is refused (test with the safety set).
8. Boards with fewer than 10 people show no ranks (test).
9. The teacher's *stuck* view shows counts only, with "fewer than 10" for small groups.
10. Every screen passes at 360 px with axe and Lighthouse 90+.

## 5. Threat notes

- **Children's data:** nicknames only; checked; parents can hide them; national boards behind a legal switch; no location, school or age beside a child.
- **Cheating:** scores come from the check run on the device and rerun on the server for national boards (packages/rerun, as competitions); impossible scores are held for review.
- **Bullying:** top 10 and your place only; no bottom lists; no comments on boards.
- **Unsafe levels:** builder and community levels reviewed before others play them.
- **AI:** Ask Bona is the existing helper with its caps and consent; error tips are a fixed reviewed list.

## 6. Work plan

- **NG-a:** Nugget file format, checks at build, player shell (offline), stars and ticks, Bona's tip (NG-1 to NG-5).
- **NG-b:** chapter map and the Grades 3–4 chapter with placeholder art (NG-10, NG-11 part, NG-20, NG-21).
- **NG-c:** Grades 5–6 and 7–9 chapters, typed Python, fix-it levels, error tips (NG-11, NG-12, NG-13, NG-15).
- **NG-d:** *Where my class is stuck* (NG-6) and the impact counts (NG-40). NG-d1 *(built)*: tries on the server and the class figures; NG-d2 *(built)*: the console page; NG-d3 *(built)*: the impact counts per Nugget; NG-d3b: chapters, most improved, weekly players.
- **NG-e:** wall of fame: class and club boards, nickname checks, parent switch, small-board rule, modules and switches (NG-31 to NG-39 without national boards).
- **NG-f:** ⏸ national boards with children (NG-30) after the lawyer's sign-off on §3.21; server rerun of scores.
- **NG-g:** Advanced chapter, replay modes, weekly Nugget, team levels (NG-14, NG-16, NG-17).
- **NG-h:** Nugget builder and community levels (NG-7, NG-18).
- **NG-i:** Nuggets in the other tools (lab, Machines, Cyber, AI Lab, courses) (NG-1, NG-8).
- **NG-j:** Junior chapter (NG-19), after the Junior tab.
