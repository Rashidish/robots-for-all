# Spec: Competitions (simulator and real-robot events)

> **Version:** 0.29 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved in principle (owner decisions 2026-11-30); prizes and sponsors are built now behind switches (§4.6); money values are settings, so nothing waits for the funding model
> Depends on: M4 simulator, worlds, courses and seasons (`content/worlds`, `content/seasons`), M5 accounts, classes, clubs, family groups and bulk certificates (`docs/specs/M5-teach.md`), back office (`docs/specs/back-office.md` §3 Competition manager, §5 Competitions), impact reporting (`docs/specs/impact-reporting.md`), submissions and assessment (`docs/specs/submissions.md`, `docs/specs/assessment.md`: AI scoring with people confirming top places).

## 1. Purpose

Competitions give learners a reason to practise, give teachers and clubs a goal for the term, and give funders visible moments. The product map has them as *learner vs learner, club vs club, school vs school*. This spec covers who runs a competition, what kinds there are, how leaderboards are shown, and the statistics every competition produces.

**Owner decisions (2026-11-30)**
1. **Real-robot events too**, not only simulator challenges.
2. **Two kinds of organiser:**
   - **Community competitions** set up by a school, club, teacher, class or other group: the organiser **chooses who can see the leaderboard**.
   - **Official competitions** run by Robots For All: the leaderboard is **public, for everyone to see**.
3. **Every competition collects statistics, as much as possible**, including how many times its pages and leaderboard were **viewed by the public**, for impact reporting.

**Taken as recommended (owner can change):** brackets by grade band, plus a no-fee-school bracket in official events; nicknames on leaderboards, never full names. **Prizes and sponsors** are built now behind switches (§4.6), with money values as back-office settings.

**Assumption challenged: "as much data as possible".** We collect everything about the *competition* (every entry, run, score, round, judge decision and view count) and break it down by every split impact reporting allows. We don't collect anything about *people* beyond what M5 already holds (no IP addresses, cookies, device fingerprints, locations or photos of children). That keeps the promise "we prove impact without tracking children" and keeps us inside POPIA, while still giving funders very rich numbers.

## 2. Kinds of competition and formats

**Organisers**

| Organiser | Who | Can run |
|---|---|---|
| **Robots For All (official)** | Back-office competition manager | Any format; national, provincial or open; brackets; public leaderboards |
| **School** | A teacher with the school's organiser right (given by the school's verified lead teacher) | Any format inside the school, or between invited schools |
| **Club** | The club's coach | Inside the club, or against invited clubs |
| **Teacher or class** | Any teacher | Between their own classes, or invited classes |
| **Other groups** | Verified organisations (libraries, NGOs, districts) | Like a school |

**Formats**

| Format | How it runs | Scored by |
|---|---|---|
| **Simulator challenge** | A course or world from `content/worlds`; entries are programs; runs any time in a window | Automatic: the server replays each program (time, points, penalties) |
| **Season skills run** | The current season's three courses (one per grade band) | Automatic replay |
| **Surprise maze day** | A secret maze number revealed at a set time; short entry window | Automatic replay |
| **Real-robot timed run** | Learners' real robots on a printed course (A4 tiles or floor tape) at a venue; a judge times each run | A judge on a phone (§4.3) |
| **Real-robot showcase** | Teams present a built robot (Phase 1–3 projects) | Judges with a published rubric (completion, function, design, presentation) |
| **Build challenge (remote)** | Teams submit photos, a short video and code (submissions spec) | AI first, then people confirm top places (assessment spec) |

**Who enters:** individual learners, teams (2–4 learners), classes, clubs, schools (a school's score from its best teams), and a **teachers' category** for teachers and coaches.

**Brackets:**
- **Grade bands:** R–3, 4–6, 7–9, plus adults and teachers.
- **Official events also have a no-fee-school bracket** (quintile 1–3) next to the open bracket, so township and rural schools compete fairly and can still enter the open bracket.

## 3. Leaderboards

| Visibility (community competitions choose one) | Who sees the leaderboard |
|---|---|
| **Entrants only** | The teams and their teachers or coaches |
| **Our school or club** | Everyone signed in at the organiser's school or club |
| **Invited groups** | All schools, clubs or classes invited |
| **All Robots For All users** | Anyone signed in |
| **Public** | Anyone, signed in or not |

- **Official competitions are always public.**
- **What a leaderboard shows:** place, team name or learner nickname, school or club name, bracket, score or time, and province. **Never** full names, surnames, photos, ages or anything a stranger could use to find a child.
- **A parent can hide their child's nickname** on public leaderboards; the entry then shows as "Learner from <school>".
- **Team names are checked** by a word filter and can be renamed by the organiser or a moderator.
- **Results states:** live (provisional) → confirmed (after judging and checks) → published, with a "provisional" label until confirmed.

## 4. Functional requirements

### 4.1 Setting up
| ID | Requirement |
|---|---|
| CP-1 | Organisers (§2) create a competition: name, format, course or rubric, brackets, entry window, team size, who may enter (open, invited groups, own school or club), leaderboard visibility (§3), and a public description. Official competitions are created in the back office. |
| CP-2 | Invitations to other schools, clubs or classes by a link or code; the invited organiser accepts for their group. |
| CP-3 | Community competitions need no approval, but their public pages and team names are moderated (§7). |

### 4.2 Simulator entries
| ID | Requirement |
|---|---|
| CP-4 | Learners enter from the editor ("Enter this program"); entries can be made offline and are sent when online, as long as they were saved inside the entry window. |
| CP-5 | The **server replays** every entry in the simulator engine to score it, so a score can't be faked on the device; the best entry per learner or team counts; the number of attempts is limited per competition. |
| CP-6 | Surprise maze days keep the maze number secret until the start time. |
| CP-5a | **What counts: the learner's recorded run, checked against a rerun (owner, 2026-12-05).** The score comes from replaying the **recorded robot calls** in the engine (CP-5), because that is the run the learner saw. The competition service also **reruns the entry's own program** (headless MicroPython) against the same world in simulated time and compares: (1) the same robot calls in the same order with the same arguments, and (2) each call's time within **5% or 100 ms of simulated time, whichever is larger**, of the recorded time. Random numbers use the seed recorded with the entry. **Match:** the entry counts as scored. **Mismatch** (different calls, order or arguments, or timing outside the tolerance): the entry is held as **low confidence**, so a person checks it before results go public (v0.4 rule), and the learner sees "We are checking this run" with no accusation. **Rerun not possible** (it errors, or passes the Worker's time or memory limit): the replay score stands, the entry is marked "not rerun", and it counts as low confidence only if it is in the top 3 or within 5% of a cut-off. Both the tolerance (5%, 100 ms) and the limits are competition settings with these defaults. Every rerun result (matched, mismatch with the first difference, not rerun) is kept with the entry for organisers and appeals. |
| CP-5b | **Where the rerun runs (owner, 2026-12-05).** On the competition service, which needs Cloudflare's **Workers Paid** plan (US$5 a month; the free plan allows 10 ms of processing per request, and a rerun takes far more). The **fallback** is the **organiser's device**: the organiser's browser reruns the entries waiting for a check when they open the competition, and sends each result. A **back-office switch** (Competitions → Settings, platform admins, audited) chooses *service* or *organiser's device*; it starts on *organiser's device* until the owner turns on Workers Paid. With *service*, an entry the service could not rerun within its limits waits for the organiser's device too. Either way the result is kept with who ran it (service or organiser). |

### 4.3 Real-robot events
| ID | Requirement |
|---|---|
| CP-7 | **Judge app** (a page in the back office or the teacher area): the judge picks the team, starts and stops a timer or scores the rubric, adds penalties, and saves. Works offline at the venue and syncs later. |
| CP-8 | **One judge is enough** (owner decision 2026-12-04: venues often have only one). A **second judge** is asked for, not required: official events start with it on, and organisers or competition managers can turn it off. When two judges score a run, their scores are averaged, and a big difference flags the entry for a head judge; a run with one judge's score stands. |
| CP-9 | Printable **course mats and judge sheets** (A4, true scale) for each real-robot format, so a school can run an event with paper and phones only. |
| CP-10 | Safety rules printed on every real-robot event pack: battery robots only (3–6 V), no mains, adult in charge of the venue. |

### 4.3a Event day (owner, 2026-12-02: on par with VEX Tournament Manager, FIRST and RoboCupJunior tools, on phones only)
| ID | Requirement |
|---|---|
| CP-14 | **Check-in:** the organiser's phone checks teams in (scan the team's printed QR or pick from the list); late or absent teams are marked; walk-in teams can be added if the competition allows. |
| CP-15 | **Robot inspection** at check-in: a checklist per format (size limit, battery only 3–6 V, no mains, no coin cells, safe edges, team's own work); pass, fix and re-inspect, or fail with a reason; a robot must pass before its first run. |
| CP-16 | **Run schedule:** the app builds a schedule of runs or matches per table or arena (cycle time set by the organiser), with breaks; the organiser can drag to change it; printable. |
| CP-17 | **On deck:** each table shows "now", "next" and "on deck" teams on any phone; teams are called by nickname or team name. |
| CP-18 | **Big screen:** any laptop, TV or projector opens a display page (no install): timer, current run, live leaderboard, schedule, and award slides; large type, works from a phone's screen mirroring too. |
| CP-19 | **No internet at the venue:** one phone's hotspot is enough (scores are a few KB); without any connection every judge phone keeps working offline and the leaderboard catches up when phones reconnect; the printed judge sheets are the fallback. |

### 4.3b Match play
| ID | Requirement |
|---|---|
| CP-20 | **Head-to-head formats** for games such as robot sumo, soccer or tug-of-war: round-robin groups, then knockout (single elimination, optional third-place match), or knockout only; byes handled automatically; seeding from groups or earlier rounds. |
| CP-21 | A referee scores each match on a phone (win, draw, loss, points, penalties, a disqualification with reason); ties broken by rules set per competition. |
| CP-22 | Brackets show on the big screen and on the leaderboard page, updating live; printable bracket sheets for paper-only events. |
| CP-23 | Match-play rules packs (sumo ring and soccer field printed on A4 tiles or floor tape, safe pushing rules, battery-only), with the same safety rules as CP-10. |

### 4.3c Judging and awards
| ID | Requirement |
|---|---|
| CP-24 | **Judging sessions:** a schedule of interview slots per judging panel (team, time, room or table), shown with the run schedule so teams aren't in two places at once. |
| CP-25 | **Judge notes and rubric** on the phone per team; notes are private to the panel and never shown to teams; strengths and one next step written as feedback that teams receive after results. |
| CP-26 | **Deliberation view:** for the head judge, all panels' rubric scores side by side, sortable per award, with flags for big differences between judges (CP-8). |
| CP-27 | **Awards beyond placings:** the organiser picks from a list (e.g. Teamwork, Best cardboard design, Best code, Rising star, Problem solver, Judges' award) or adds their own; each award has rubric criteria; certificates through the certificate service. |
| CP-28 | **Volunteer roles and training:** judge, referee, inspector, scorekeeper; a 10-minute on-phone training per role (how to use the app, the rubric, fairness and child-safety rules) that must be finished before the role's screens open. Volunteers are adults with accounts; organisers assign roles. |

### 4.3d micro:bit timing gate
| ID | Requirement |
|---|---|
| CP-29 | **Timing gate:** two micro:bits, one at the start line and one at the finish, each with a light sensor (the micro:bit's own LEDs as a light sensor, or a cheap light-dependent resistor) or a contact switch; the start gate sends a radio message when the robot crosses; the finish gate measures the time and sends it to a third micro:bit plugged into the judge's phone or laptop (WebUSB/serial), which records it in the judge app for that run. Target accuracy 1/100 s. |
| CP-30 | A ready-made timing program (`.rfa.json`) and a wiring and setup page in the Electronics library; a calibration step before the event; the judge can always override with the stopwatch. |
| CP-31 | The timing gate doubles as a lesson: "Build a race timer" (Phase 2, radio), linked from the sim-radio work. |

### 4.4 Results, certificates and appeals
| ID | Requirement |
|---|---|
| CP-11 | Organisers confirm results; official results also need the competition manager, and AI-scored entries follow the assessment spec (a person confirms the top 3 per category and entries near a cut-off). |
| CP-12 | **Certificates and badges** through the certificate service: participation for every entrant; placings for top places; team certificates list nicknames. |
| CP-13 | **Appeals:** one tap for a teacher or coach within 3 days; a person decides; the outcome is recorded. |

### 4.5 Statistics (owner decision 3)
Every competition records, from the moment it opens:

| Group | Measures |
|---|---|
| **Participation** | Entrants, teams, learners, teachers, classes, clubs, schools, organisations; first-time entrants; returning entrants from earlier competitions |
| **Who** | By grade band, grade, gender, age band, province, quintile, area (city, township, town, rural), user type, language |
| **Activity** | Entries and attempts per entrant; time from window opening to first entry; offline entries; simulator vs real-robot runs; programs' size (blocks used) |
| **Results** | Score and time distributions per bracket; completion rate (finished the course); improvement between rounds and seasons; no-fee bracket vs open bracket results |
| **Judging** | Judges, scores per judge, flagged differences, appeals and their outcomes, time to confirm results |
| **Views (public)** | Views of the competition page, the leaderboard and results, by signed-in vs public visitors and by day, counted with the anonymous counter from impact reporting (no ids, cookies or IP addresses) |
| **Outcomes** | Certificates and badges issued; learners who started new lessons after competing |
| **Cost and sponsor** | Event costs entered by the organiser (optional); sponsor reach (learners, schools and views in a sponsored competition) |

- All measures flow into **impact reporting** (new competition measures in its catalogue, the same splits and the **minimum group size of 10** in reports).
- **Organisers** see their own competition's statistics; **official** competitions' statistics are available to the back office and can be published in the public impact page.

### 4.6 Sponsors and prizes (owner, 2026-12-02: don't wait for the funding model)
| ID | Requirement |
|---|---|
| CP-32 | **Sponsors** (switch, off by default): an official competition or season can name a sponsor: name, logo (SVG or small PNG, from our domain), a one-line message and a link, shown on the competition page, results page, certificates' footer (optional) and the newsletter slot; never on learner screens inside lessons or the editor, never targeted with personal data. |
| CP-33 | **Prizes** (switch, off by default): the organiser lists prizes per place or award (what, value band, who provides it); prizes are delivered **through the school or club**, never to a child's address; the platform records "prize handed over" confirmed by the school or club. |
| CP-34 | **Sponsor report:** for each sponsored competition, a report from impact reporting (entrants, schools, provinces, no-fee bracket, views, certificates) with the minimum group size of 10, exportable as PDF. |
| CP-35 | Sponsor and prize settings and every change are in the back office with an audit log; the sponsor list is checked against a short rule list (no alcohol, gambling, tobacco, weapons, political parties, or products aimed at children's data). |

### 4.7 Switches for every kind of competition (owner, 2026-12-12: "all competitions must be behind an on/off switch; this gives flexibility")

| ID | Requirement |
|---|---|
| CP-36 | **Master switch** `competitions` (site feature switch, back office): off hides every competition page, leaderboard, entry form and the judge app, and the server refuses every competition call. |
| CP-37 | **A switch per kind**, each also needing the master: `community_competitions`, `official_competitions`, `simulator_challenges`, `real_robot_events`, `match_play`; `sponsors` and `prizes` (CP-32, CP-33) stay as they are; hosted events have their own (event builder EV-32). |
| CP-38 | **Who may organise:** a switch per kind of organiser (school, club, family, foundation, event organiser) and for teachers and classes; and an **override per organisation** in the back office (switch one organisation off, with a reason). A foundation also needs its licence switch (foundations FO-38). |
| CP-39 | **Switching off while a competition runs:** entries, judging and new competitions stop; entrants and organisers still see results read-only; certificates already issued stay valid; nothing is deleted, and switching back on carries on where it stopped. The organiser is told. |
| CP-40 | Every switch is checked by the server, not only by pages; every change is in the audit log with who, when and why. **Defaults:** off on the live site until the owner switches them on; the drafts preview may have them on for review. |

## 5. Non-functional requirements

- **Low data:** leaderboards are small pages (under 30 KB), cached offline; results update without reloading the whole page.
- **Phones:** everything at 360 px, including the judge app.
- **Fairness:** server replay, entry windows on the server clock, limited attempts, one account per learner.
- **No new dependencies.**

## 6. Technical notes

- **Operational data** in Supabase (back-office spec §6.1): competitions, brackets, invitations, entries, runs, judge scores, appeals, results, with row-level security by organiser and visibility.
- **Server replay** of simulator entries in a Worker using `packages/sim` (the same engine as the editor), so scores match what learners saw.
- **M5 event batches in the background** (CLAUDE.md §4) are built here: entries and judge scores sync in batches when a connection returns.
- **View counting:** the anonymous counter from impact reporting (§4.2 there) gains page kinds `competition`, `leaderboard`, `results`.
- **Statistics:** nightly aggregates into `stats_daily` (impact reporting §8).

## 7. Security, privacy and child safety (threat notes)

| Risk | Mitigation |
|---|---|
| Children identifiable on public leaderboards | Nicknames and school or club only; parents can hide a nickname; no photos, ages or full names |
| Offensive team names or descriptions | Word filter, organiser and moderator rename, report button |
| Cheating (edited scores, outside help) | Server replay, server clock windows, limited attempts, a second judge for top places when one is available, appeals, teacher attestation for real-robot runs |
| Adults contacting children through competitions | No messaging between entrants; invitations go between organisers only |
| Photos or video of children at events | The platform never asks for them; remote build challenges follow the submissions spec (face checks and blurring) |
| Data beyond the minimum | Statistics come from competition activity and existing M5 fields; views are counted without ids, cookies or IP addresses |
| Unsafe real robots | Event packs with battery-only, low-voltage rules and an adult in charge |

## 8. Acceptance criteria

- [ ] A teacher sets up a class competition with "Entrants only" visibility; another class can't see it; switching to "Public" shows it to a signed-out visitor (e2e).
- [ ] An official competition's leaderboard is public and shows nicknames and schools only; a parent-hidden nickname shows as "Learner from <school>" (e2e).
- [ ] A simulator entry made offline inside the window counts; one made after the window doesn't; the server's replay score matches the editor (unit, e2e).
- [ ] The judge app scores a real-robot run offline and syncs; two judges' differing scores flag the entry (e2e).
- [ ] Certificates are issued for participation and placings; an appeal is recorded and decided (e2e).
- [ ] Every measure in §4.5 appears in impact reporting with the minimum group size; leaderboard views are counted without ids (unit, database test).
- [ ] Event day: a test event checks in 10 teams, fails and re-inspects one robot, runs a schedule on 2 tables with on-deck screens and a big-screen leaderboard, with phones offline for part of it (e2e).
- [ ] Match play: 6 teams in 2 round-robin groups then a 4-team knockout produce the right bracket, byes and winner (unit, e2e).
- [ ] Judging: a volunteer can't open judge screens before training; panel notes never reach teams; awards issue certificates (e2e).
- [ ] Timing gate: a simulated gate pair sends times that land on the right run in the judge app; the judge can override (unit); real accuracy checked on devices (people check).
- [ ] People checks: a real-robot event run at a pilot school with printed mats and phones; judges' sheets checked for clarity.

## 9. Work plan

One PR per step; ⏸ marks a stop for review.

1. **CPT-1: competitions and community organisers** (CP-1 to CP-3): data model, set-up screens, invitations, leaderboard visibility, brackets. *Built 2026-12-03:* migration 0047 (competitions, accepted groups, organiser rights, blocked words, moderation, all audited), `/competitions/` (the list anyone may see; set-up, opening, invitation codes and organiser rights for teachers and coaches; behind the accounts switch) and the back office **Competitions** page (hold, hide and show; blocked words). Showing a leaderboard to everyone signed in or the public needs a verified school or club; a name or description with a blocked word waits for a moderator. Until entries exist (CPT-2), "entrants" means the organiser's own group and the accepted groups.
2. **CPT-2: simulator entries** (CP-4 to CP-6): enter from the editor, offline entries, server replay, attempts, secret maze days; M5 event batches. *Built 2026-12-03:* migration 0048 (entries, five-minute tickets, attempts 1–20 set on a draft, a maze number per competition shown only once it opens, the best entry: finished first, then points, then time), the competition service `apps/compete` on `/compete/` (ADR-0025: asks the database as the entrant, replays the recorded robot calls in `packages/sim` on the competition's course and maze, writes the score as the service role; the phone's score is never read), and **Enter this run** under the robot world for learners (their own session on the phone) and adults in an adults or teachers bracket. Entries wait on the phone (up to 10) and are sent in the background when a connection returns; one saved inside the window counts if it arrives within 7 days of the close. Teams enter in CPT-3 with team names. Rerunning the program itself on the server is CPT-2b.
2b. **CPT-2b: rerun the program** (CP-5a, CP-5b). *Part 1 built 2026-12-05 (CPT-2b1):* simulator **patch 0006** (build rfa8): when the board says so, the firmware never sleeps but moves a **virtual clock** (5 ms when it waits, 4 ms per 256 bytecodes when busy, the browser's own yield), and random numbers come from a **seeded generator** (mulberry32) whose seed the on-screen micro:bit reports when the program starts; `firmware.mjs` is built beside `firmware.js` for Workers and Web Workers. **`packages/rerun`**: a headless micro:bit with no screen, sound or radio, the robot world (`packages/sim`) moving in step with the virtual clock, the run ending at the recorded Stop or when the course ends, a limit on clock moves for a program that never waits, and the CP-5a comparison. The editor's robot world now starts its clock when the program starts (not when the micro:bit loads), and keeps the **seed** and the learner's **inputs** (buttons and touch pins on the micro:bit picture, sliders and gesture buttons, each with the world's time; the world's own light and bumps are not inputs) with the run; an entry sends both, the competition service checks them and migration **0070** keeps the seed, the packed calls and the inputs with the entry (service role only). **What is compared:** only calls that **change the robot** (a motor's speed, both motors stopping, the pen): a program that polls a button and says "stop" every loop makes one call per loop, and a phone's loops run a little slower than the rerun's, but the robot does the same. A browser test enters a run and reruns it headless with the same firmware: it matches. Sound-level events (thresholds) are not played back; a program that uses them may not rerun the same. *Part 2 built 2026-12-05 (CPT-2b2):* migration **0071**: each entry keeps its rerun result (match; mismatch with the first difference; not rerun and why), who ran it (service or organiser) and when; the tolerance is a competition setting (`rerun_share` 0.05, `rerun_ms` 100). **Where reruns run** is the back-office switch **Competition reruns** (owners, audited), starting on *the organiser's device*. With *service*, the competition service reruns each entry after it answers (`ctx.waitUntil`, the firmware bundled into the Worker, at most 1.5 million clock moves); a rerun that can't finish there is offered to the organiser's device, which also takes any entry the service hasn't rerun within 10 minutes. On the organiser's device, opening the competition reruns what waits, one entry at a time in a Web Worker (stoppable); a phone that can't load the firmware keeps nothing and tries again next time. **The people check:** an entry needs a check while its rerun waits, after a mismatch, or when it couldn't be rerun and is its entrant's best run in the top 3 of a bracket or within 5% of third place's score. Results can't be confirmed until none needs a check. The organiser (a competition manager for official competitions) sees each one with the entrant's nickname or team, the score, the first difference in words and the program, and decides: **the run stands**, or **remove this run** with a reason; a removed entry is kept aside (`competition_entries_removed`) for appeals and no ranking counts it (its try is given back). Both decisions are audited. The learner sees "We are checking this run" under **Enter a competition**, never why. Leaderboards are not changed: a run being checked shows as before until it is decided, as results are provisional until confirmed.
3. **CPT-3: leaderboards and official competitions** (§3): visibility rules, public pages, nickname hiding, team-name checks, back-office set-up for official events. *Built 2026-12-04:* migration 0049 (teams of 2–4 made by a teacher or coach from one class, one team per learner, members fixed once the team has entered, attempts counted per team; the leaderboard: the best entry per entrant placed within its bracket (Grades R–3, 4–6, 7 and up, teachers, adults; a learner's bracket comes from their grade, a team's from its oldest member's), with team name or nickname, school or club, province and a no-fee school mark, never a family group's name and never an adult's name; "entrants only" means the organisers, those who entered and the teachers of classes with an entrant; a parent can hide their child's nickname on boards everyone signed in or the public can see; a team name with a blocked word shows as "Team from <school>" until a moderator keeps or renames it; results stay "provisional" until confirmed in CPT-5; official competitions set up, changed as a draft and opened by a competition manager, audited). On `/competitions/` each open or closed competition has a **Leaderboard** button and a link to share (`?c=<id>`); the last 5 boards seen stay on the phone for looking at offline. Teachers and coaches make teams under **Teams**; parents hide a nickname under their child on the account page. The back office gains **Official competitions** and team names to check on **Competitions**.
4. **CPT-4: real-robot events** (CP-7 to CP-10): judge app (offline), two-judge rule, printable mats and judge sheets, safety pack. *Built 2026-12-04:* migration 0050 (judges chosen by an organiser from their school or club's staff, head judges, competition managers judge official events; scores sent from phones with an id made on the phone so a resend saves once, a judge corrects their own score; timed runs are time plus 5 s per penalty or did not finish, showcases score works, design, explains and teamwork 0–5 each; with two judges a run is their average, flagged when they differ by more than 10% of the time or 3 points, and a head judge's score is final; *changed 2026-12-04 (migration 0060, owner decision): one judge's score stands and is never flagged for being alone; official events start by asking for a second judge, and competition managers can turn that off on Official competitions;* judged runs join the leaderboard, flagged ones marked "being checked"; every entrant in a real-robot event is a team, of one learner or more). The **judge app** `/competitions/judge/?c=<id>` keeps the competition and its teams on the phone after one visit, with a big timer, typed times, penalties, the showcase criteria and a head judge's decision; scores wait on the phone and are sent when a connection returns, and one the database refuses stays with its reason until the judge removes it. Organisers choose judges, ask for two judges and see every judge's scores under their competition. The **event pack** `/competitions/pack/` prints the safety rules (CP-10), how to run the event, four course tiles at true scale (start, straight, wiggle, finish: a 19 mm line, like insulating tape, joining tile to tile, with a 10 cm check bar) and judge sheets for timed runs and showcases. The back office can set up official real-robot events.
5. **CPT-5: results, certificates and appeals** (CP-11 to CP-13). *Built 2026-12-04:* migration 0051 (after the close, an organiser confirms the results, or a competition manager for official events; not while a judged run waits for the head judge or an appeal waits for a decision; confirming fixes the places in the leaderboard's order and gives every learner who entered a certificate, "took part" or 1st to 3rd place in their bracket, each team member their own with the team's name and members' nicknames; the board stops saying "provisional"; reopening, with a reason, takes the certificates' codes back; all audited). Appeals: a teacher or coach of a class with an entrant taps **Appeal** and writes what to look at, until 3 days after the close; one waits per entrant; the organiser upholds or dismisses it with a sentence the teacher sees (upholding records the decision: any change to a score is made in the judge app or by the organiser before confirming). Certificates come from the certificate service (`POST /cert/competition`), like badge certificates: with consents a and c, the name only with consent b, a medal picture without words (gold, silver, bronze or green), the school or club as the issuer (Robots For All for official events); the code checks on `/verify/` with the competition and place, never a name. Teachers print a class's certificates under **Your classes in competitions**; parents print their child's under the child on the account page; competition managers confirm official results and decide their appeals in the back office. No competition is AI-scored yet, so the assessment spec's checks wait for one that is.
5a. **CPT-4b: event day** (CP-14 to CP-19): check-in, inspection, run schedule, on deck, big-screen display, venue without internet. *Built 2026-12-04:* migration 0052 (an organiser turns on event day for a real-robot competition and sets the tables, minutes per run and whether walk-in teams may join; organisers and judges check teams in as here, late or absent, add walk-ins by name (no members, so no certificates) and inspect each robot against six items: the event's size limit, batteries only 3 to 6 V, no mains, no coin or button cells, no sharp edges, the team's own work; passed needs every item, fix and failed need a reason; while event day is on, a team's runs are refused until its robot has passed; the schedule is built from the teams checked in (or all teams before check-in starts), round by round across the tables, with a break after a set number of runs; the organiser swaps slots with up and down buttons, the phone's way to drag; event day settings and building the schedule are audited). The **event page** `/competitions/event/?c=<id>` has Check-in (scan a team's printed QR card with the phone's camera where the browser can, or tap Here, Late or Absent; print the team cards), Inspection (the checklist) and Schedule (settings, build, move, print). The **big screen** `/competitions/screen/?c=<id>` turns every 15 seconds through each table's timer with now, next and on deck, the leaderboard, what's coming up and, once results are confirmed, the awards; `&table=<n>` shows one table large on a phone beside it (CP-17). It asks for news every 20 seconds, for anyone who may see the leaderboard, and keeps the last state on the device; the event page does too (CP-19). The event pack says one phone's hotspot is enough and the paper sheets are the fallback. Organisers turn event day on under Judges; the judge app links to the event page and marks robots not yet inspected.
5b. **CPT-4c: match play** (CP-20 to CP-23): round-robin and knockout brackets, referee scoring, live brackets, rules packs. *Built 2026-12-04:* a new format, **real robot matches** (sumo, soccer), migrations 0053 and 0054. The organiser sets the rules: groups (0 means a knockout only), how many go through from each group, points for a win and a draw, tie-breakers (points, score difference, score for, fewest penalties) and a third-place match; new rules clear a draw nobody has played. **Draw the groups** gives every team a random lot (the last tie-breaker and the knockout's seeding) and makes a round robin in each group by the circle method; on event day only teams checked in whose robot didn't fail inspection are drawn. **Draw the knockout** (after every group match) seeds the teams that go through into a bracket of 2, 4, 8… with byes for the top seeds; winners move on by themselves. Referees are the competition's judges: the judge app shows a **referee screen** for match play (pick the match, score, penalties, a disqualification with a reason; a group match may be a draw, a knockout needs a winner, a disqualified team loses); results wait on the phone until the database has them, a newer result for the same match replaces it, and a match can't change once the next match has a result. The bracket (group tables and knockout rounds, team names only) shows on the leaderboard page, on the big screen as its own view and in the organiser's card, and prints on A4. Places: the final's winner 1st, its loser 2nd, the third-place match's winner 3rd, or both semi-final losers 3rd without one; everyone else took part. The event pack adds the match rules, a sumo ring printed as four quarter tiles (radius 17 cm, so a quarter fits A4), a soccer field plan, a blank 8-team bracket and a group table.
5c. **CPT-4d: judging and awards** (CP-24 to CP-28): judging sessions, notes and feedback, deliberation view, awards, volunteer roles and training. *Part 1 built 2026-12-04 (CP-24 to CP-27):* migration 0055. Organisers make **judging panels** (a name and a room or table), put judges on them and build **interview slots** (3 to 30 minutes each): each team goes to the panel with the fewest teams, in the first slot that doesn't overlap one of its runs; building again replaces the slots (audited); the slots print. In the judge app, judges see their panel's slots and score each team's interview on the showcase rubric with **private notes** (only head judges see them) and **feedback** for the team (what it did well, one next step), kept on the phone until the database has it; feedback with a blocked word is refused, since children read it. **Deliberation:** head judges see the judges' average per criterion for every team, ranked for any award, with teams flagged where two judges' totals are 5 or more apart, and each judge's scores and notes. **Awards:** organisers add awards from the list (teamwork, best cardboard design, best code, rising star, problem solver, judges' award) or their own named award (blocked words refused), each with the criteria it's judged on; head judges choose the winning team; results can't be confirmed while an award has no winner. Confirming gives each member of the winning team an award certificate (a rosette, "Award: <name>"), printed and checked on /verify/ like place certificates. Teachers see their teams' feedback and awards after results, without the judges' names. *Part 2 built 2026-12-04 (CP-28):* migration 0056. Each judge row now has **roles** (judge, referee, inspector, scorekeeper; all four by default), set by the organiser on the judges list (audited), which shows whether each volunteer has trained. Each role has a **training** on the phone: what the role does, three rules for every volunteer (fairness, never alone with a learner and no photos, nicknames only) and four questions with three choices; every answer must be right (the database holds the answers), and a volunteer can try again. A pass lasts two years and covers that role at every competition. A role's screens (scoring, interviews, match results, check-in, inspection) open once the volunteer has that role and its training; organisers and competition managers are exempt. Offline, the screens open and the database refuses work from an untrained volunteer when it arrives.
5d. **CPT-4e: micro:bit timing gate** (CP-29 to CP-31): timing program, judge app link over WebUSB, setup page, lesson. *Built 2026-12-04:* two micro:bits, not three: the **finish gate** is the one plugged into the judge's phone or laptop by USB, so no third board is needed. Each gate is a **contact switch** (two strips of kitchen foil on pin 0 and GND, closed by foil under the robot), which is cheaper and steadier than the LED light sensor. The start gate sends a radio message; the finish gate times the run on its own clock and prints `time:<ms>`. The ready-made program (`content/lessons/p2-timer-01/programs/timing-gate.rfa.json`) is typed MicroPython with no pause in its loop, good to 1/100 s; block programs wait 20 ms each time round, which the lesson uses as its Investigate question. In the judge app, a timed run has a **micro:bit timing gate** panel: open the program in the code editor, the setup page (Electronics topic **Timing gate**, with calibration: button B prints a 1-second test time, button A cancels a run), and **Connect the finish gate** (WebUSB, Chrome or Edge); each time goes in the run's time box for the judge to check, and the stopwatch still works. The lesson **Build a race timer** (`p2-timer-01`, `in_review`) builds the gates in blocks.
6. **CPT-6: statistics** (§4.5): measures in impact reporting, view counting, organiser statistics page. *Built 2026-12-04:* migration 0059. **Views:** opening a competition from a shared link, its leaderboard or its results adds one view per tab, sent signed out with only the day, the page and whether someone is signed in on the device (no account, cookie or IP address), under the counters' shared per-minute limit; drafts aren't counted, and views while offline aren't kept. **Impact reporting:** a nightly step adds ten competition measures to the report builder's catalogue (entrants, returning entrants, teams, simulator attempts with offline ones, real-robot runs, certificates, appeals, judges, page views, and learners who started a new lesson within 60 days after a competition closed), with the usual learner splits, the format as Kind and the minimum group size. **Organisers** open **Statistics** under their competition (competition managers: Official competitions → Statistics): participation (learners, adults, teams, classes, schools and clubs, teachers, first-time and returning), learners by grade, gender, province, quintile and area, activity (attempts, finished, offline, runs, hours to the first entry), finishing times in four bands, judging (judges, scores, appeals upheld, hours to confirmed results), views by page and day, certificates and new lessons afterwards. Counts of people below the minimum group size show as "fewer than 10", with the next smallest hidden too when only one would be, so it can't be worked out from the total. The organiser may enter what the event cost (audited). The **sponsor report** now shows page views (sponsor reach). Not counted yet: programs' size in blocks, score distributions per bracket, improvement between rounds and seasons, and the no-fee bracket against the open one (they need the results data per bracket; a later step).
7. ⏸ **Owner review**, then a pilot event.
8. **CPT-7: sponsors and prizes** (CP-32 to CP-35), switches off by default. *Part 1 built 2026-12-04:* migration 0057; site switches `sponsors` and `prizes` (off). **Sponsors** are kept by competition managers on Competitions → Sponsors: a name, one line (120 characters), an https link and a logo (PNG up to 30 KB or a plain SVG without scripts or outside links), kept in the database and shown only as a picture from our own domain. Saving needs the rule list confirmed; blocked words are refused; retiring a sponsor takes it off every competition. An official competition names one sponsor (Official competitions). Seasons can't name a sponsor yet (seasons are content files; a later step). **Prizes:** the organiser (or a manager) lists prizes for 1st to 3rd place (in every grade group) or a special award: what, a value band (under R100, R100 to R500, R500 to R2 000, over R2 000) and who provides it; they can't change once results are confirmed. After results, each prize shows its winners (team name or nickname, as on the leaderboard) and a teacher of a winner's class, or staff of their school or club, confirms "handed over". Every change is audited. *Part 2 built 2026-12-04:* while the `sponsors` switch is on (and always in the drafts preview), an official competition's leaderboard and results show its sponsor: the logo, "Sponsored by" and the name, linked with `rel="sponsored"`, and the one line. While `prizes` is on, they show its prizes, and after results each winner's team name or nickname with "handed over" or "waiting"; a winner's teacher sees **Confirm it was handed over**. Organisers of community competitions list prizes for 1st to 3rd place under their competition (prizes for special awards are added in the back office for now). **Sponsor report** (migration 0058): for a sponsored official competition after results, competition managers open a printable page (save as PDF from the print dialog) with entrants, schools and clubs, entrants from no-fee schools, certificates printed, prizes handed over and learners by province; counts below the minimum group size (report settings, at least 10) show as "fewer than 10", nothing is named, and each opening is audited. Page views joined the report with statistics (CPT-6). Not built: the sponsor on certificates' footer (optional in CP-32; certificates stay unbranded for now) and the newsletter slot (with the newsletter).
9. **Remote build challenges** (SUB-4d, submissions spec). *Part 1 built 2026-12-16 (SUB-4d1):* migration 0255: the `build_remote` format with teams and judges, the `remote_builds` switch, team hand-ins through the submission kit, judges scoring each hand-in with the showcase rubric. *Part 2 (SUB-4d2):* the pages. *Part 3 (SUB-4d3):* migration 0256, the AI's first score through the helper service (behind `ai_checks`, with consent), provisional until a person scores; a person must score the top three, those within 5% of third place and the unsure before results are confirmed. *Part 4a (SUB-4d4a):* migration 0257, the gallery: behind the `remote_build_gallery` legal switch, the organiser's choice (public challenges only) and every member's parent's consent, each entry reviewed by a person; no team names. *Part 4b (SUB-4d4b):* the pages: the organisers' review, *Gallery* on a closed challenge and the parents' consent on Your account. Remote build challenges are complete.

## 10. AI · Revenue · Risks

**AI**
- Scores remote build challenges against the rubric (assessment spec), with people confirming top places.
- Can suggest fair brackets from past results.

**Revenue** *(built behind switches; amounts are settings)*
- Sponsored seasons and official competitions (a funder's name on the competition page, never on learner pages).
- Event packs for schools that can pay.
- Statistics and public views are the sponsor's evidence.

**Risks**
- **Unfair comparisons between rich and poor schools.** Mitigation: grade-band brackets and the no-fee bracket.
- **Organisers abandon community competitions.** Mitigation: templates for each format and automatic scoring for simulator ones.
- **Volunteer judges are scarce.** Mitigation: simulator formats need none; real-robot packs make judging simple.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.24 | 2026-12-12 | CPT-8 built (§4.7): switches in the database (migration 0176) checked by triggers, the back office's *Competition switches* page, the `competitions` site switch, the *Paused for now* notice |
| 0.24 | 2026-12-16 | SUB-4d1 built: remote build challenges in the database (§9 step 9) |
| 0.25 | 2026-12-16 | SUB-4d2 built: *Build at home* in the set-up form (judges, no event day), the team's hand-in page and the hand-ins in the judge app |
| 0.26 | 2026-12-16 | SUB-4d3 built: the AI's first score of remote builds, shown to judges as provisional; people score the top three, those near the cut-off and the unsure before confirming |
| 0.27 | 2026-12-16 | SUB-4d4a built: the remote build gallery in the database, behind its legal switch, the organiser's choice and parents' consent, each entry reviewed by a person |
| 0.29 | 2026-12-24 | The big screen (CP-17 to CP-19) is a sub-switch of competitions (modules MOD-g4aa, `big_screen`, on); off, `/competitions/screen/` says so and its links go |
| 0.28 | 2026-12-16 | SUB-4d4b built: the gallery's pages (organisers' review, public gallery, parents' consent); remote build challenges complete |
| 0.23 | 2026-12-12 | Owner: §4.7 switches for every kind of competition, who may organise and per organisation (CP-36 to CP-40); step CPT-8 |
| 0.22 | 2026-12-05 | CPT-2b2 built (§9 step 2b): rerun results, the back-office switch, the organiser's device, the people check |
| 0.21 | 2026-12-05 | CPT-2b1 built (§9 step 2b): the headless rerun; CP-5a compares only calls that change the robot |
| 0.20 | 2026-12-05 | Owner: CP-5b, where the rerun runs: the competition service on Workers Paid, the organiser's device as the fallback, a back-office switch between them |
| 0.19 | 2026-12-05 | Owner: CP-5a, what counts for a simulator entry: the recorded run is scored, checked against a rerun of the program (same calls, timing within 5% or 100 ms); mismatches go to a person; CPT-2b unblocked |
| 0.1 | 2026-11-30 | First version from the owner's decisions: real-robot events too; community competitions choose leaderboard visibility, official ones are public; full statistics including public views; prizes and sponsors wait for the funding model |
| 0.2 | 2026-12-02 | Owner: on par with VEX, FIRST and RoboCupJunior event tools, on phones only: event day (check-in, inspection, schedules, on deck, big screen, no-internet venues), match play (round-robin, knockout), judging and awards (sessions, notes, deliberation, awards, volunteer training), micro:bit timing gate; steps CPT-4b to CPT-4e |
| 0.3 | 2026-12-02 | Owner: nothing waits for the funding model. Sponsors and prizes (§4.6, CP-32 to CP-35) built behind switches; prizes delivered through schools or clubs; sponsor reports; step CPT-7 |
| 0.10 | 2026-12-04 | CPT-4b built (§9 step 5a note): walk-ins are a name only; the inspection checklist's six items; runs refused until a robot passes, only while event day is on; check-in and inspection need a connection (a hotspot), the event page and big screen keep the last state |
| 0.11 | 2026-12-04 | CPT-4c built (§9 step 5b note): robot_match format; places in match play; sumo ring radius 17 cm to fit A4; new rules clear an unplayed draw |
| 0.18 | 2026-12-04 | Owner decision: one judge is enough (CP-8); a second judge is asked for, not required, official events included (migration 0060) |
| 0.17 | 2026-12-04 | CPT-6 built (§9 step 6 note): anonymous view counts, ten competition measures in impact reporting, the organiser's statistics page and event cost, views in the sponsor report |
| 0.16 | 2026-12-04 | CPT-7 part 2 built (§9 step 8 note): sponsor and prizes beside leaderboards behind switches, teachers' hand-over, organisers' prizes, sponsor report (counts, minimum group size); certificate footer not built |
| 0.15 | 2026-12-04 | CPT-7 part 1 built (§9 step 8 note): sponsors with the rule list and a logo kept in the database; prizes per place or award with value bands; hand-over by the winners' teacher, school or club; switches off |
| 0.14 | 2026-12-04 | CPT-4e built (§9 step 5d note): two micro:bits (the finish gate is the receiver), foil contact switches, typed MicroPython timing program, lesson p2-timer-01 |
| 0.13 | 2026-12-04 | CPT-4d part 2 built (§9 step 5c note): volunteer roles, a training per role with four questions, valid two years; organisers exempt |
| 0.12 | 2026-12-04 | CPT-4d part 1 built (§9 step 5c note): panels, interview slots avoiding runs, notes and feedback, deliberation (flag at 5 points apart), awards with certificates; results wait for award winners |
| 0.9 | 2026-12-04 | CPT-5 built (§9 step 5 note): places per bracket, 1st to 3rd; reopening takes codes back; an upheld appeal records the decision, the score itself is changed before confirming |
| 0.8 | 2026-12-04 | CPT-4 built (§9 step 4 note): penalties are 5 s each; the two-judge thresholds (10% of the time, 3 showcase points) |
| 0.7 | 2026-12-04 | CPT-3 built (§9 step 3 note): grades 10–12 race in the 7–9 bracket (shown as "7 and up"); a parent's hiding covers all-users boards as well as public ones |
| 0.6 | 2026-12-03 | CPT-2 built (§9 step 2 note); CPT-2b added: rerun the program itself |
| 0.5 | 2026-12-03 | CPT-1 built (§9 step 1 note) |
| 0.4 | 2026-12-03 | Owner confirmed: unlike the community library, competitions keep a person confirming the top 3 places, results within 5% of a cut-off and low-confidence scores before results go public; everything else stays automatic |
