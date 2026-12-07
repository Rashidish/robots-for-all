# Spec: Event builder (a library of event building blocks)

> **Version:** 0.19 · **Date:** 2026-12-07 · **Owner:** Rashid Ishmail · **Status:** Approved in principle (owner, 2026-12-06)
> Depends on: competitions (`docs/specs/competitions.md` v0.19: everything built in CPT-1 to CPT-7), back office (`docs/specs/back-office.md`: roles, review flow, GitHub App), certificates (`apps/cert`), impact reporting (`docs/specs/impact-reporting.md`), M5 accounts and consent (`docs/specs/M5-teach.md`).
> First outside event to fit: the ITU *Robotics for Good Youth Challenge 2026–2027* (Health emergencies) rulebook and Local Chapter Organizer guidelines, run by an external organiser on our platform.

## 1. Purpose

**Owner decision (2026-12-06):** event hosting is **fully configurable in the back office**. We keep a **library of event functionality** (building blocks), and any event is built from it: our own competitions, a school's sumo day, or an outside competition with its own rulebook. A new event should need **configuration, not code**; code is needed only when the library lacks a block, and then the new block joins the library for every later event.

Today each format (timed run, showcase, match play, simulator challenge) is hard-wired. The ITU challenge showed the cost: its mission score sheet, ranking, knockout, team rules and reports needed thirteen changes. With blocks, those become settings plus a few new blocks.

**Assumption challenged: "fully configurable".** A blank canvas with dozens of settings is how event tools become unusable for a teacher on a phone. So configuration happens at two levels:
- **Templates** (made once by a competition manager in the back office, reviewed, versioned): a whole event design built from blocks, such as "Robotics for Good 2026–27", "Sumo day" or "Timed line run".
- **Events** (made by any organiser, often on a phone): pick a template, then set only what an organiser should decide (date, venue, tables, entry window, invitations). Teachers never see the block settings.

## 2. Scope

**In scope:** the block library, templates, the back-office template builder with a dry run, the blocks the ITU event needs, and turning today's formats into templates (nothing existing is lost).
**Out of scope:** travel, visas and passports for international finals (kept off the platform, §7); payments for entry fees (events are free; the kit store has its own spec).

## 3. Users and journeys

- **Competition manager (back office)** opens **Events → Templates → New**, starts from a copy (for example "Timed run"), and adds blocks: *Registration (guest teams, up to 8, birth-year categories)*, *Inspection checklist (custom items)*, *Mission score sheet*, *Round timer (2 min, reset keeps time and penalties)*, *Paired halves*, *Qualifying (best single round, tie-breakers)*, *Score knockout (top 8, crossed)*, *Branding pack*, *Exports (team list, results, post-event report)*. A **dry run** fills the template with 24 made-up teams and plays a whole event in a minute, so mistakes show before anyone uses it. The template goes to **review**; once approved it is published to the library.
- **External organiser** (a verified organisation) creates an event from the published template, uploads its logos for the branding pack, sets the date, venue and boards, opens registration, and shares the link.
- **A coach from another school** (no Robots For All account needed for learners) registers a team: team name, members' names and birth years, school, province, coach's name, and the consents the template asks for.
- **On the day:** check-in and accreditation badges, inspection with the event's own checklist, practice slots, randomised pairs on the two halves, referees scoring the mission sheet on phones with the round timer, the ranking and knockout on the big screen, awards, certificates in the event's design, and the exports for the outside body that afternoon.

## 4. Functional requirements

### 4.1 The library and templates
| ID | Requirement |
|---|---|
| EV-1 | **Blocks:** each block is one piece of event functionality with a **settings schema** (Zod), a description, the screens it adds and the data it records. Blocks are code; their settings are data. The library lists every block with its version. |
| EV-2 | **Templates** are JSON files in `content/events/<id>/template.json` (plus pictures and printable sheets), composed of blocks and their settings, checked at build against each block's schema and against each other (for example, a knockout needs a ranking to seed from). Like other content they change through the back office as reviewed pull requests, so every template has history and a reviewer. |
| EV-3 | **Template builder** in the back office (Events → Templates): add, order and configure blocks with forms generated from their schemas; copy a template; see which settings an organiser may change (**organiser settings**) and which are fixed (**locked**, for example an outside rulebook's points). |
| EV-4 | **Dry run:** the builder plays a whole event with generated teams, random scores and absences, shows the schedule, ranking, knockout and exports, and lists any rule it couldn't apply. A template can't be sent to review until a dry run passes. |
| EV-5 | **Versions:** an event keeps the template version it was created from; a newer version never changes an event already open. |
| EV-6 | **Today's formats become templates** (timed run, showcase, robot matches, simulator challenge, season skills run, surprise maze day), with the same behaviour and tests, so organisers lose nothing. |

### 4.2 Blocks (first set)
| ID | Block | Settings (examples) |
|---|---|---|
| EV-10 | **Registration** | Platform teams (classes, clubs, as today) and/or **guest teams** without accounts; team size (1–8); individuals allowed; fields asked (from a fixed list: team name, member names, birth year, school, province, coach name and email, robot name); coach must be 18 or over; deadline; maximum teams; list approval by the organiser. |
| EV-11 | **Categories** | By grade band (today), **by birth year** (ranges per category, set per edition) or by age; mixed teams use the **oldest member**; teams compete only within their category. |
| EV-12 | **Consents** | Which consents a registration needs (for example media consent for an outside body to publish photos, with a parent's consent for children), wording per template, recorded per participant with time and wording version; an event can't start a team without them. |
| EV-13 | **Accreditation** | Check-in (today) plus printable badges per role (participant, referee, organiser, volunteer) in the branding pack's design. |
| EV-14 | **Inspection checklist** | Any number of items (yes/no or a measurement with limits, for example "fits 480 × 280 mm start zone", "emergency stop", "fully autonomous", "theme decoration", "robot name"); which items fail a robot; re-inspection. Today's six items become the default list. |
| EV-15 | **Practice slots** | Practice boards and slot length; a slot passes to the next team if its team is absent. |
| EV-16 | **Pairing and boards** | Boards or tables, teams per board at once (1, or 2 on **paired halves**), randomised and balanced pairing, rotation between boards. |
| EV-17 | **Round timer** | Length (for example 2 min), countdown or count-up, timer starts before robots, what a reset does (keeps time and penalties, resets the field), early stop. |
| EV-18 | **Mission score sheet** | Items with points per count (with an optional maximum), bonuses with conditions (for example "all three in slots: +5"), penalties, all **per category** (Junior and Senior can differ); referee enters counts on the phone, the total is computed; printed sheets match the phone screen. |
| EV-19 | **Timed run** | Today's time plus penalties (CPT-4), as a block. |
| EV-20 | **Rubric** | Today's showcase and judging rubrics (CPT-4, CPT-4d), any criteria and weights. |
| EV-21 | **Qualifying and ranking** | Number of rounds; ranking by best single round, sum, average or best *n*; an ordered list of **tie-breakers** (highest single round, total points, fewest absences, fewest penalties, draw by lot). |
| EV-22 | **Knockout by score** | 4, 8 or 16 advance from the ranking; crossed pairing (1 v last…); higher score wins; a tie is replayed, then the better qualifying rank wins; third-place match. Today's match-play groups and knockout (CPT-4c) stay as their own block. |
| EV-23 | **Field set-up draw** | Random positions for game pieces drawn at the start of each round, the same on both halves when the template says so, shown to referees and on the big screen. |
| EV-24 | **Awards** | Places per category (for example Winner, First runner-up, Second runner-up) and extra awards with rubrics (today's CPT-4d), with a limit when the outside body sets one. |
| EV-25 | **Certificates** | Our design (today) or the **branding pack's design**; participation, place and award certificates; can be switched off when an outside body issues its own. |
| EV-26 | **Branding pack** | The organiser's and any outside body's logos and colours on event pages, the big screen, badges, sheets and certificates, placed by the template's layout; Robots For All shown only as "Runs on Robots For All" in the footer when the template says so. Sponsors (CPT-7) stay a separate block. **Owner decision (2026-12-06):** Robots For All sells event hosting as a service, so these are the outside organisation's events: its branding leads (logos and colours; colours must pass WCAG AA contrast, fonts stay ours, everything served from our domain) and Robots For All appears smaller, as the service provider (CLAUDE.md §10 exception). |
| EV-27 | **Exports** | Registered team list, results per category, the winners' details, the judging panel and participation counts (with gender), as CSV and a printable PDF; a **post-event report** pack that fills the outside body's headings from the event's statistics. |
| EV-28 | **Simulator entries** | Today's CPT-2 entries and rerun check (CP-5a) as a block, so a template can mix a simulator qualifier with a real-robot final. |

### 4.3 Roles
| ID | Requirement |
|---|---|
| EV-30 | **External organisers:** a verified organisation (back office: Organisations) gets an organiser account that can run events from published templates, with the same roles and training as CPT-4d (referee, inspector, scorekeeper, plus accreditation and floater from the template). **Owner decision (2026-12-06):** an external organiser is a new kind of organisation, *event organiser*, registered with its register number, never holding classes. **Owner rule:** nobody runs an event or takes part until they are verified and their consent is received: an event organiser makes or opens an event only once verified, and a guest team is approved only once every member's consents are recorded (without list approval, it is approved when the last consent arrives). |
| EV-31 | Only competition managers make, change and publish templates; organisers change only organiser settings. |

## 5. Non-functional requirements

- **Phones:** every organiser and referee screen at 360 px; the template builder is a back-office (laptop) tool.
- **Offline at the venue:** as CPT-4b; a template's blocks and sheets are cached when the event opens.
- **Speed:** a dry run of 24 teams finishes in under a minute.
- **Languages:** block screens through i18n; a template's own words (mission names, rubric criteria) are translatable like lessons.
- **No new client dependencies.**

## 6. Technical notes

- **Blocks** live in a new package `packages/events` (schemas, scoring, ranking, pairing and knockout logic, all pure functions with unit tests), used by the site, the judge app, the back office and the database checks.
- **Templates** in `content/events/` (build-checked like worlds and seasons); **events** in Supabase, storing the template id and version and the organiser settings. Scores keep the block's raw entries (counts, times), so a total can be recomputed and audited.
- **ADR-0026, Event blocks and templates**: why blocks are code and templates are reviewed content (not a free-form rules engine), and how versions work.
- Today's competition tables stay; a migration links each existing competition to its template (EV-6).

## 7. Security, privacy and child safety (threat notes)

| Risk | Mitigation |
|---|---|
| Guest teams bring children's full names and birth years onto the platform | Only the fields the template asks for, from a fixed list (EV-10); the **external organiser is the responsible party** and we are its operator (an operator agreement, like schools); names kept encrypted like M5 names and shown only on the organiser's screens, badges, certificates and exports; deleted 12 months after the event unless the organiser renews; never on public pages (nicknames or team names only, as §3 of the competitions spec) |
| Passports, ID numbers, travel details for international finals | Never collected (CLAUDE.md §7); the organiser handles them outside the platform |
| Media consent | Recorded per participant (EV-12); the platform still never asks for photos of children |
| A template with harmful settings (for example public names) | Settings that touch children's data are limited by the block schema; templates are reviewed before publishing |
| Organiser misuse | Verified organisations only; audit log on every event change and export |
| Outside branding misuse | Logos uploaded as plain SVG or small PNG (as sponsors, CPT-7), shown only from our domain |

**Legal switch** (CLAUDE.md §7): guest-team registration and external organisers are built behind the back-office legal switch **`guest_teams`**, off until the lawyer's sign-off is recorded; the server checks it. Platform teams (today's accounts) don't need it. The questions are in `docs/legal/lawyer-review.md` §3.2. The site switch **`guest_teams`** (back office: Site settings) also hides the registration page and the organiser's guest panel until it is switched on.

**Name keys:** guest names are locked with the current name key, bound to the team and the member's seat (the coach's name to the team). The daily key rotation doesn't re-lock them; they count in `name_key_counts()`, so an old key stays in `NAME_KEYS` until the guest teams locked with it are deleted (at most 24 months after their event).

## 8. Acceptance criteria

- [ ] Every existing format runs from its template with the same results as before (unit, e2e).
- [ ] A competition manager builds the Robotics for Good 2026–27 template from blocks only, passes a dry run and publishes it after review (e2e).
- [ ] A dry run reports a broken template (a knockout with no ranking) instead of publishing it (unit).
- [ ] An external organiser runs an event from it: 20 guest teams from 8 schools register with consents, are inspected with the custom checklist, play 2 qualifying rounds in random pairs on two halves with the 2-minute timer, are ranked by best round with the tie-breakers, and the top 8 play a crossed knockout with a replayed tie and a third-place match (e2e).
- [ ] Junior and Senior use different points and penalties on the same mission sheet; totals match the rulebook's worked examples (unit).
- [ ] Certificates and badges show the branding pack; the exports produce the team list, results and post-event report (e2e).
- [ ] Guest members' names never appear on public pages and are deleted after the retention period (database test).
- [ ] People checks: the ITU template checked against the printed rulebook by a person; a rehearsal event with real referees on phones.

## 9. Work plan for Claude Code

One PR per step; ⏸ marks a stop for review.

1. **EV-a: blocks and templates** (EV-1, EV-2, EV-5), ADR-0026: `packages/events`, `content/events/`, build checks; today's formats as templates (EV-6) with the existing tests passing.
2. **EV-b: template builder and dry run** (EV-3, EV-4, EV-31) in the back office, with review and publishing.
3. **EV-c: registration, categories and consents** (EV-10 to EV-12, EV-30): guest teams, birth-year categories, consents, external organisers, encrypted names and retention; guest teams and external organisers behind the `guest_teams` legal switch.
4. **EV-d: scoring blocks** (EV-17, EV-18, EV-23): round timer, mission score sheet per category, field set-up draw; judge app screens and printed sheets.
5. **EV-e: running the event** (EV-13 to EV-16, EV-21, EV-22): accreditation badges, inspection checklists, practice slots, paired halves, qualifying ranking with tie-breakers, knockout by score.
6. **EV-f: branding, certificates, awards and exports** (EV-24 to EV-27).
7. **EV-g: the Robotics for Good 2026–27 template** in `content/events/rfg-2026-27/`, from the rulebook (V11) and organiser guidelines, `in_review`.
8. ⏸ **Owner review**, then a rehearsal event with an external organiser.

## 10. AI · Revenue · Risks · Owner actions

**AI**
- Drafts a template from an uploaded rulebook (blocks and settings), always reviewed and dry-run before publishing.

**Revenue** *(settings, nothing waits for the funding model)*
- External organisers can run events free; sponsors of outside events use the sponsor block (CPT-7).
- The event builder is a strong offer to provinces and outside competitions, and every event feeds impact reporting.

**Risks**
- **Too many settings.** Mitigation: templates and organiser settings (§1); the dry run.
- **An outside rulebook changes mid-season.** Mitigation: template versions (EV-5); a new version for new events, a careful change for open ones by a competition manager.
- **Rulebook ambiguities** (for example the Senior wrong-zone penalty is written two ways in V11). Mitigation: the template notes each ambiguity and the organiser confirms it with the rule owner.

**Owner actions**
- Confirm with the external organiser that it is authorised by the outside body for the 2026–27 season (the outside body's organiser applications closed in 2026).
- Lawyer review of guest-team registration and the external-organiser operator agreement.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | First version from the owner's decision: event hosting fully configurable in the back office from a library of event blocks; templates and organiser settings; first outside template the ITU Robotics for Good 2026–27 challenge |
| 0.2 | 2026-12-06 | EV-a built (ADR-0026): the first nine blocks (registration, simulator entries, check-in, inspection, timed run, rubric, match play, awards, certificates) and today's six formats as templates in `content/events/`, checked in CI and compared with today's code and database defaults; competitions store `template_id` and `template_version` (migration 0101). Categories, guest teams and the ITU blocks come in EV-c to EV-f |
| 0.3 | 2026-12-06 | EV-b built: *Event templates* in the back office for competition managers only (EV-31): new templates start from a copy; blocks are added, moved and removed, each with a form generated from its schema (lists in order, rows for rubric criteria) and an *organisers may change this* tick per setting (the rest locked); the dry run (24 made-up teams, about one in ten absent, one in twenty failing inspection, seeded) plays every block and shows the schedule, ranking, matches, awards, certificates and exports; saving opens a pull request with the template as a draft at the next version; the review kind `event_template` (migration 0102): only competition managers send, approve or ask for changes, never their own, and a dry run of the file on main must pass before it is sent (EV-4). Test plan B161 |
| 0.4 | 2026-12-06 | EV-c part 1 built: blocks *registration* version 2 (platform and/or guest teams, 1–8 members, fields from the fixed list, coach 18 or over, deadline, maximum, approval), *categories* (by birth year or by age on 31 December of the event's year; oldest member decides; ranges can't overlap) and *consents* (take part always; a parent's for under-18s; wording version), all played by the dry run. Database (migration 0103): the `guest_teams` legal switch (off); an event's settings and year stored when it is a draft; guest teams, members and consents tables no app role can read; names and the coach's name stored only as the certificate service's ciphertext; registration only with exactly the fields asked, the category worked out by the database; the organiser's list without names, approval and refusal with a reason; names opened only for the organiser and logged; deletion 12 months after the event (once renewable by 12 months), run by the daily job. Part 2: the certificate service routes and the screens |
| 0.5 | 2026-12-06 | EV-c part 2 built: the certificate service's `/cert/guest-team` (the coach, signed in and ticking 18 or over, sends exactly the fields asked; names locked and bound to the team id and seat) and `/cert/guest-names` (the organiser, with a recent sign-in); migration 0104 (team ids chosen by the service, the coach's member list with consents recorded and needed, the organiser's `event_setup`, guest names counted per name key); the organiser's *Guest teams* panel on a competition (draft: who may register, team size, fields, categories, consents; open: the registration link, approval and refusal, Show names, keep 12 months more); the coach's page `/events/register/#<code>` (sign in, register, record each member's consents, withdraw); the site switch `guest_teams`. Part 3: external organisers (EV-30) and events from back-office templates |
| 0.6 | 2026-12-06 | EV-c part 3 built (migration 0105): the *event organiser* kind of organisation (registered only while the `guest_teams` legal switch is on; verified in the back office like a registered club; no classes; events only once verified and only from templates published to organisers); templates published to organisers recorded in `event_templates` with the format they run on (the six built-ins at version 1; the back office records a version when its approval or withdrawal merges, or with a button), a draft's template chosen from the published ones of its format (`set_competition_template`), an open event keeping its version (EV-5); guest teams approved only once every member's consents are recorded. Site: *Event organiser* on the account page's register form, and a template choice on the competition form when a format has more than one |
| 0.7 | 2026-12-06 | EV-d part 1 built (`packages/events`): blocks `round_timer` (EV-17), `mission_sheet` (EV-18, sheets per category with items, bonuses and penalties, totals always recomputed from the referee's counts, `floor_zero`) and `field_draw` (EV-23, a seeded draw per round or once, mirrored halves); the template builder edits a list of objects (a sheet, field pieces) as JSON checked by the block's schema, starting from the block's example; the dry run plays them (two rounds on the sheet, best round counts; timer and draw in the schedule). Part 2: the referee's phone screens, printed sheets and the format a mission-sheet event runs as |
| 0.8 | 2026-12-06 | EV-d part 2 built (migrations 0106, 0107): mission-sheet events run as a new format, `robot_missions`, with a built-in template *Mission day* (`content/events/mission-day`); a template's scoring (sheets, timer, draw) is recorded with it in `event_templates` and never changes for that version; the referee's phone sends counts only and the database computes the points (`mission_points`, the same sums as `scoreSheet`), refusing counts that can't be right; judged runs and the leaderboard rank mission rounds by points, best round counts, and two referees more than 10% (or 3 points) apart are flagged. Judge app: a mission screen with the round timer, the field set-up for the round (the same on every referee's phone) and counters; a printed score sheet per template at `/competitions/sheet/<template>/`. For now platform teams play the sheet for all; sheets per category apply once guest teams' runs are scored (EV-e) |
| 0.9 | 2026-12-06 | EV-e part 1 built (`packages/events`, `eventday.ts`): blocks `accreditation` (EV-13: badges per role with the event, role and team name, never a surname, photo or birth year), `inspection` version 2 (EV-14: any yes/no or measured items with limits, which fail a robot, attempts; today's six items are the default list), `practice` (EV-15), `boards` (EV-16: one team per board or two on paired halves, random balanced pairing that avoids repeat pairs while it can and shares out playing alone, rotation), `qualifying` (EV-21: best, sum, average or best *n*, tie-breakers in order, each tie says which tie-breaker decided it; it needs a mission sheet, as timed runs and showcases keep their own ranking) and `knockout_score` (EV-22: top 4/8/16 crossed, higher score wins, a tie replayed then the better rank wins, third place, or both semi-final losers share third); the dry run plays them. Part 2: the database and the event-day screens |
| 0.10 | 2026-12-06 | EV-e part 2a built: the template's checklist decides inspection on the server (migration 0108: `inspect_robot` checks each answer against the item's limits, refuses unknown items and *fix* on the last attempt, counts attempts; events without a checklist keep the six items); `competition_event_day` carries the template's rules; the inspector's screen shows yes/no and measured items (an unticked box is a no; notes don't stop a robot); `/competitions/badges/` prints badges per role (nickname and team for participants, blank badges for the other roles); the schedule tab shows practice slots and each round's boards, drawn from the competition's id so every phone shows the same plan. Part 2b: qualifying ranking and knockout by score |
| 0.11 | 2026-12-06 | EV-e part 2b built (migration 0109): the database ranks a mission event's teams from the judged runs by the template's qualifying block (best, sum, average or best *n*; tie-breakers in order; the draw by lot comes from the competition's and team's ids, so it is the same on every screen; teams still level share a place) and says which tie-breaker decided each tie; absent and failed-inspection teams are left out. The knockout is worked out from the ranking (top 4/8/16, largest power of two that fits, crossed; the higher seed named first in every heat), the head judge or organiser records each heat (only for heats whose teams are known; a replay only after a tie), a tie replayed and then the better rank wins; third place from the semi-final losers. A recorded heat counts only while the bracket still puts the same teams there. The event-day screen gets a Results tab; results seen are kept on the phone for offline viewing |
| 0.12 | 2026-12-06 | Owner decision: event hosting is a service; outside organisations' branding (logos and colours, AA contrast) leads on their events, Robots For All smaller as the service provider (EV-26) |
| 0.13 | 2026-12-07 | EV-f part 1a built: blocks `branding` (where the pack shows; "Runs on Robots For All"), `awards` version 2 (place names per category, awards beyond placings, at most *n* a team) and `certificates` version 2 (our design, the pack's design, or off; which kinds); a template whose certificates use the pack's design must put the pack on certificates. Migration 0110: the organiser sets the event's logos (PNG or SVG data URLs, shown only as images from our domain), an outside body's name and logo, and one colour, refused unless it reads on white at 4.5:1; audited without the logos; anyone who may see the event reads the pack |
| 0.14 | 2026-12-07 | EV-f part 1b built: the organiser's *Event branding* form on their event (logo and outside body's logo, PNG or SVG up to 30 KB; outside body's name; a colour checked for AA contrast as you type, the same check as the database) with a preview; the pack's band (logos, names, colour, "Runs on Robots For All" in small print) on the event-day page, the big screen and each badge, wherever the template's branding block puts it; the last pack is kept on the phone for offline use. Part 1c: printed sheets and certificates |
| 0.15 | 2026-12-07 | EV-f part 1c built: certificates follow the template's certificates block (migration 0111, `competition_certificate_design`, for the certificate service only). *Ours*: today's design; *branding*: the pack's logos at the top (or the names when no logo can be drawn), the pack's colour for the borders and the event name, "Runs on Robots For All" small at the foot; *off*: the certificate service refuses, as the outside body issues its own. Only the kinds the block allows print (taking part, places, awards). The pack's band also tops each printed mission score sheet when the sheet is opened for an event (`?c=`) and the pack is on sheets; without an event the sheet stays static |
| 0.16 | 2026-12-07 | EV-f part 2 built: the `exports` block (which files; the outside body's report headings, each filled from one count: teams, participants, female, male, categories, schools, teams that came, teams that passed inspection, rounds scored, judges, places and awards) and migration 0112 `competition_event_exports`, for the organiser only and audited (`competitions.export`). The *Exports* page (linked from event day for organisers) shows the post-event report, the registered teams (nicknames only), results, winners (place names from the awards block), judging panel and participation counts with gender per category, each as CSV (text that starts like a formula is made safe) or printed. Counts of people below the minimum group size (impact reporting, 10) are withheld, female and male together. **Owner decision (2026-12-07):** guest registration also records each member's gender; the winners' export carries guest members' names; every registration (class or guest) accepts the event's terms and conditions (EV-f part 3, guest parts behind `guest_teams`; terms text from the planning chat). The dry run fills the report's headings |
| 0.17 | 2026-12-07 | EV-f part 3a built: each guest member gives gender (female or male, required; migration 0114 `guest_members.gender`, checked by `register_guest_team`, the certificate service and the coach's form). `competition_event_exports` counts approved guest teams and their members (participants, gender per category, schools by name) with class teams, still withheld below the minimum group size. Part 3 is split: 3b guest teams on event day, 3c guest names in the winners' export, 3d terms. **Owner decisions (2026-12-07):** the terms are one Robots For All event terms document, versioned in the back office and published after the lawyer; an outside organiser may add extra terms to its event; registrations are asked only once a version is published |
| 0.18 | 2026-12-07 | EV-f part 3b built: an approved guest team becomes an event-day team (migration 0115, `competition_teams.guest_team_id`), kept in step with its approval (withdrawn or refused before it takes part: removed; after check-in, inspection or a score: refused). Check-in refuses a guest team while any member's consent is missing (verified and consented first). Its category comes from the members' birth years for ranking and places; its places and awards are kept per team (`competition_guest_awards`), as its members have no accounts. Event day shows it as *Guest team* with its school; the team list and winners exports mark guest teams. Members' names stay encrypted until part 3c |
| 0.19 | 2026-12-07 | EV-f part 3c built: the winners' export names guest winners' members for the outside body. The database marks which seats may be shared (migration 0116 `guest_shared_seats`: only when the event asks for the `names_to_outside_body` consent and the member's consent is recorded at the event's wording version); the *Exports* page asks the certificate service to open the names (`guest-names`, the organiser with a recent sign-in, audited) and fills in only those, in seat order, counting the rest as *Names not shared*. Names are never stored in the clear; without a recent sign-in the list shows the teams only, with a note |
