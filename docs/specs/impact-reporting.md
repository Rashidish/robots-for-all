# Spec: Impact reporting — numbers that show the platform's value, without tracking anyone

> **Version:** 0.38 · **Date:** 2026-12-31 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-29; build after the queue items before it)
> Depends on: back office (`docs/specs/back-office.md`, ADR-0009–0011), M5 accounts and records (`docs/specs/M5-teach.md`, `docs/specs/M5-family-and-personal.md`), account data through `/db/` (ADR-0017), answer sheets (`docs/specs/answer-sheets.md`), CAPS reference (`docs/specs/caps-reference.md`), Junior teacher observations (Junior J-7b).

## 1. Purpose

Teachers, learners, clubs, schools, the education department, funders (businesses, foundations), investors and partners each need different proof that Robots For All works. Today the platform keeps the records needed to show this, but nothing turns them into reports.

This spec adds **impact reporting** to the back office: a catalogue of measures, reports that can be configured for any audience, downloads, and a public impact page. The rule that can't be broken: **reports show counts, never individuals, and no trackers or analytics are used** (CLAUDE.md §2, §10).

**Owner decisions (2026-11-29)**
1. **All users are covered, not only schools.** The platform is open to everyone, so every report covers school classes, clubs, family groups, personal (adult) learners, teachers, coaches and parents, and can be split by user type.
2. **Prints are a measure.** Count printed and downloaded lessons, answer sheets, templates and mission sheets **by lesson, grade, kind and language**.
3. **Gender and age are collected** in the smallest form that answers funders' questions (§5): an age band rather than a birth date. **Gender is a required question on enrolment for everyone** (owner decision, 2026-11-29), asked once, so nobody enters it again and every report has it.
4. **All reporting is configurable in the back office**: which measures, splits, filters, periods, audiences and groups of schools or programmes go into each report.

**Taken as recommended (2026-11-29; the owner can change them at any time):**
- A **public impact page**.
- **Downloaded reports for funders first**; funder logins later.
- **Before-and-after checks** on one key lesson per phase.

**Assumption challenged: "analytics on everything".** Page-view analytics would count visits, not learning, would break the no-trackers rule, and would put zero-rating at risk. The measures here come from what learners and teachers actually do (sheets recorded, lessons taught, checks done), plus anonymous print counts. That evidence is stronger for funders and safer for children.

**Assumption challenged: "the system sees all the use".** It doesn't. Printed handbooks and offline phones are where the poorest schools will use the platform most. The two counters in §4.2 (prints, and "I taught this to N learners") are there so the reports don't undercount exactly the learners funders care about.

## 2. Who wants what

| Audience | Their question | Main measures |
|---|---|---|
| Learners | Am I getting better? | Lessons done, badges, "I can" ratings, phases reached (on their own page; not a back-office report) |
| Teachers and coaches | Is my class or club covering the work? | CAPS codes covered by term, lessons taught, prints, who's behind (their own classes only, M5) |
| Clubs | Are we growing? | Members, projects built, competition entries, lessons taught |
| Parents and families | Is my child learning? | Lessons done, badges (their own family only, M5) |
| Schools and principals | Is it worth the time? | CAPS coverage per grade and term, teachers active, cost to the school |
| Education department | Does it support CAPS, fairly and in home languages? | Coverage by grade and term, by province, quintile and area; languages used; teacher confidence |
| Funders (business, foundations, CSI) | Who did our money reach, and what changed? | Reach, teachers trained and certified, fairness splits, gender and age, learning gains, cost per learner, stories |
| Investors and partners | Will it grow, efficiently? | Growth, return rate, cost per active learner, kit demand, content growth |
| Team (us) | Where do we improve? | All of the above, plus content quality, helper safety and data use per lesson |

## 3. Measures (the catalogue)

Each measure has an id, a definition, its source and the splits it allows. The catalogue lives in code with its words in i18n; reports choose from it (§6).

**Reach**
- `active_learners`: learners with a record (sheet, mission, observation) in the period.
- `taught_learners`: learners reached through "I taught this to N", including paper-only classes.
- `teachers_active`, `coaches_active`, `parents_active`.
- `schools`, `clubs`, `family_groups`, `personal_learners`.
- `provinces_reached`.

**Prints and downloads (owner decision 2)**
- `prints`: printed or downloaded handbooks, slides PDFs, answer sheets, templates and Junior mission sheets.
- Split by lesson, phase, grade, kind, language, user type and period.
- `answer_sheets_returned`: answer sheet codes recorded from paper.

**Fairness**
- Splits by school or club **quintile** (1–5), **area** (city, township, town, rural village, farm), **province**, **language**, **user type**, **gender** and **age band** (§5).

**Learning**
- `lessons_completed`, `phase_progression` (learners moving from Build to Control to Integrate).
- `i_can_ratings` (self-ratings on assessment items), `teacher_observations` (Junior "seen / not yet").
- `badges_awarded`.
- `learning_gain`: before-and-after checks on one key lesson per phase (§4.3).
- `caps_coverage`: the share of a grade's CAPS codes for a term covered by lessons taught.

**Teachers**
- `lessons_taught`.
- `teacher_confidence`: a two-question check at the start and end of a term.

**Teacher training** (owner request, 2026-11-29; from the teacher courses, `docs/specs/teacher-pd.md`)
- `teachers_enrolled` and `teachers_completed`, per course (Foundation, Intermediate, Senior, AI and robotics).
- `course_completion_rate`, `final_check_pass_rate`, `average_hours` per course.
- `modules_passed` (from the training record; repeats counted separately as `modules_repeated`).
- `certificates_issued` and `pd_points_reported` (teachers whose points went to SACE, and the total points).
- `followup_done`: teachers who completed the 30-day follow-up reflection.
- `course_feedback`: average ratings for content, method, pace and usefulness.
- `trained_teacher_reach`: learners in classes whose teacher completed a course (from M5 classes), the link funders ask for between training and learners.
- Splits: course, phase taught, province, quintile, area, gender, user type (school teacher, coach, other) and period. Same minimum group size of 10.

**Cost and access**
- `cost_per_active_learner`: platform running cost entered monthly in the back office, divided by active learners.
- `free_lessons_share`: the share of lessons costing R0. `average_kit_cost`: from `cost_estimate_zar`.
- `data_per_lesson`: the lesson's size from the build.
- `offline_share`: records made offline, later synced.

**Engagement**
- `return_rate`: learners active in two or more weeks of a month.
- Parent engagement (built with PE-f3, parent engagement spec PE-20, §18): `parents_opted_in` (snapshot, by channel), `parent_messages`, `parent_deliveries` (by channel and status), `parent_replies` (*We did it*, *Not yet*, *Help*, in the app or WhatsApp), `home_views` (Try at home pages opened, anonymous), `parent_badges`, `parent_showcases`, `parent_opt_outs`, `parents_reached` (monthly) and `parent_spend_cents` (monthly, for the cost per parent reached).
- `competition_entries` (built with competitions CPT-6: `competition_entrants`, `competition_returning`, `competition_teams`, `competition_attempts`, `competition_runs`, `competition_certificates`, `competition_appeals`, `competition_judges`, `competition_views` (anonymous) and `competition_learning_after`; competitions spec §4.5); from the event builder's Follow page (EV-71, migration 0387): `event_follow_views` (anonymous) and `event_team_follows`.
- Newsletter (built with newsletter NL-d2, newsletter spec NL-10): `newsletter_subscribers` (snapshot, by channel, section and language; subscribers carry no province, gender or age band), `newsletter_sends` (sent or refused for good, by language), `newsletter_leaving` (unsubscribed or removed after bouncing), `newsletter_views` (public archive views, anonymous, by the issue's month) and `newsletter_flipbook` (STEM Brief flipbook opens and PDF downloads, anonymous, by the issue's month; NL-f).
- Community project library (built with project library PL-e3c, PL-17): `library_makers_level`, `library_makers_title` and `library_makers_projects` (snapshots of makers with a published project, by level, title, and projects published), `library_published` (original or remix, by phase from PL-d3), `library_shared` (by phase, original or remix; PL-d3), `library_built` (the 🛠️ reaction, by phase only; PL-d3), `library_reactions` (by kind only: who reacted is a hash) and `library_levels_reached` (by level and time since the maker's first published project). Learners carry their facts; adults their own province, gender and age band. The share of Legends and Inventors from no-fee schools comes from the quintile split.

**Trust**
- `content_reviewed` (published items with `reviewed_by`).
- `helper_safety` (refusals, 👎 hides).
- `privacy_requests` handled and their response time.
- `safety_incidents` (entered by the team).

**Stories** (later, §10): short case studies collected with consent, attached to reports by hand.

## 4. New things to record

### 4.1 Who (profiles; details in §5)
- **Learners and adults:** gender, required at enrolment; age band (§5).
- **Schools and clubs:** province, quintile (schools only) and area type, entered by the back office at verification or by the teacher or coach when setting up.
- **Family groups and personal learners:** optional province, entered by the parent or adult.
- **User type:** worked out from existing data, not entered: school class, club, family group, personal learner, teacher, coach, parent.

### 4.2 Prints and "I taught this"
- **Print counter:** every Print and Download button for handbooks, slides PDFs, answer sheets, templates and mission sheets, and the browser's own print (the `beforeprint` event), adds 1 to an **anonymous counter**.
  - Each count carries the lesson id, the kind, the language, the lesson's grades, and the user type when someone is signed in.
  - It carries **no account id, no cookie and no IP address**. Offline prints are queued on the device and sent when online.
  - The counter is first-party (our own domain, through `/db/`). It can be switched off in site settings.
- **"I taught this to __ learners":** on every lesson page, signed-in teachers and coaches can enter how many learners they taught the lesson to, with the date (default today). Signed-out teachers can do the same as an anonymous count, with grade and province optional.
  - Feeds `taught_learners` and `lessons_taught`.
  - Signed-out teachers can add the class's gender counts (§5.3).

### 4.3 Before-and-after checks
- One key lesson per phase gets a 3–5 question check, at the start (Predict) and again at the end (Make). Machine-marked, on screen or on the answer sheet.
- **First lesson:** `p2-mcu-01` Microcontroller basics. Then one Phase 1 lesson and one Junior mission set.
- Stored as two scores on the learner's existing record. Reports show only the change, aggregated.

### 4.4 Teacher confidence
- A two-question check (how confident teaching robotics, how confident with CAPS Coding and Robotics, 1–5), offered at the start and end of each term. Optional, and never asked more than twice a term.

### 4.5 Where active users are (owner, 2026-12-20)

Active signed-in users counted by place, **globally**, down to suburb at most and **never street level**. Counts only: no GPS, no location permission, no pings, and nothing about a person's location is stored.

| # | Requirement |
|---|---|
| IR-30 | **Active** = a signed-in user (learner or adult) who signed in or synced in the period (month by default; week and term in reports). Counted from the sign-ins and syncs the app already makes; **no extra pings**, nothing sent from a signed-out device. |
| IR-31 | **Place from the IP, read and dropped:** the sign-in service (and the sync path) reads Cloudflare's request area (country, region, city) at the edge, adds one to that area's count for the period, and **stores no IP address, no area and no time against the person**. GPS and the browser's location are never used. |
| IR-32 | **Counted once per period:** the account keeps only a flag *counted in <period>* (no place); a user seen again in the same period is not counted twice. If a user is seen in two areas in one period, the first counts. |
| IR-33 | **Suburb from the site, not the IP:** a user who belongs to a school, centre or club is also counted at that site's suburb (from its registered address; a school's is public through its EMIS number). Home learners and adults without a site stop at **city**. IP-based suburbs and postal codes are never used (mobile networks route through a few hubs, so they mislead). |
| IR-34 | **Drill-down:** country → province or state → city (from the IP, labelled **approximate**) → suburb (from sites only). Every level follows the minimum group of 10 (smaller groups hidden and merged into "other"); never below suburb. |
| IR-35 | **Measures:** `active_users_place` (period, country, region, city, user type: learner or adult) and `active_users_site_suburb` (period, country, region, city, suburb), nightly into `stats_daily` and the report builder, with a table and a choropleth by province or state; schools and centres as map points only when each shows 10 or more. Offered to funders, foundations (their own sites), the department and the public page (country and province only). |

### 4.6 Devices not signed in, lesson and tool use, and hardware (owner, 2026-12-20)

The same rules as §4.5: counts only, no ID, no cookie, nothing linked to a person or account, area read from the request and dropped, minimum group 10, never below city (suburb only through a site). Counted like prints (§4.2): the device adds up and sends **one small batch a day**, queued offline.

| # | Requirement |
|---|---|
| IR-36 | **Devices not signed in**, once per device per month, with a "counted in <month>" note kept only in the browser's own storage: **visited** (the app opened), **active** (a lesson or tool used, IR-37) and **registered** (an account made on a device that carried the note). Reported as *devices*, never added to people: a shared computer counts once, one person on two devices twice, a cleared browser again. Search-engine robots and pages fetched without the app running are not counted. |
| IR-37 | **Lesson and tool use**, once per device per item per day, split signed in and not signed in: opens of each lesson; uses of the code editor, simulator, electronics lab, AI Lab, Junior, and Machines, Electronics and Cyber topics. Signed-in lesson opens sit beside `lessons_completed` to show drop-off. |
| IR-38 | **Learning actions** (counts, same batch): program runs, micro:bit and other boards flashed, live board connections, sensor readings shown, simulator missions finished, circuits that work in the lab, AI models trained. These, not page views, are the headline use measures. |
| IR-39 | **Boards by type:** flashes and connections by controller (micro:bit V1 and V2, ESP32, Pico; `content/controllers`). **Distinct boards per month:** on connect the device reads the board's ID (as Meet your board does), scrambles it with a **code that changes every month**, and sends only the scrambled value, the board type and the area. The server keeps scrambled values only to count how many differ that month, then **deletes them and the month's code**, keeping the number. A board can't be followed between months and is never tied to an account, device or time (the board ID rule). |
| IR-40 | **Expansion boards by driver:** each flash records which robot profile's driver went onto the board (Robotbit, Motor:Bit, Super:bit and others; ADR-0008). Distinct expansion boards are **estimated** from distinct pairs of scrambled micro:bit ID and driver per month (same monthly code, same deletion). During a live connection the app checks for the board's chip and marks the count **confirmed**; otherwise **chosen only**. Boards sharing a chip (PCA9685) are told apart by the profile. Reports label pairs as estimates. |
| IR-41 | **Measures:** `devices_visited`, `devices_active`, `devices_registered` (month, country, region, city); `lesson_opens` (lesson, signed in or not, area); `tool_uses` (tool, signed in or not, area); `learning_actions` (action, tool, area); `boards_in_use` and `board_flashes` (controller, area); `expansion_boards` and `expansion_flashes` (profile, confirmed or chosen, area); `hardware_share` (lesson uses with a real board against the simulator). Into `stats_daily`, the report builder and, for totals by country and province, the public page. Rate limits and outlier flags as for prints; anonymous counts reported apart from signed-in ones. |

## 5. Gender and age (owner decision 3)

POPIA treats every learner under 18 as a child: consent comes from a parent or guardian (and the school where relevant), and we collect the minimum (CLAUDE.md §7). So:

**5.1 Age: a band, never a birth date**
- **School and club learners:** the grade already gives the age band, so nothing new is asked.
- **Children in family groups, and learners not in a grade:** the parent chooses a band (5–6, 7–9, 10–12, 13–15, 16–17).
- **Adults:** an optional band (18–24, 25–34, 35–49, 50+), chosen by the adult. The existing "18 or older" tick stays. Once an adult answers the neutral age screen (access and profile AP-6a, behind `adult_age_screen`), the band is worked out from the kept birth year and month instead, at once and before every nightly stats run, so it stays right as they get older (AP-b3, migration 0395); the year and month never reach a report.

**5.2 Gender: required at enrolment, for everyone (owner decision, 2026-11-29)**
- **One question on the existing enrolment forms**, answered once, so there's no separate admin step and every report covers every user:
  - a teacher or coach adding a learner to a class or club (one by one, or as a list: one tap per row);
  - a parent adding a child to a family group;
  - an adult starting as a personal learner, a teacher, coach or parent account (their own gender).
- The form can't be saved without an answer.
- **Choices: female or male**, nothing else (owner decision, 2026-11-29: no "prefer not to say" and no third option). The same two words, **Male** and **Female**, on every form, for children and adults alike.
- **To confirm with the lawyer (§5.4):** whether a required gender question with only two options and no way to decline meets POPIA's minimum-data rule for children (CLAUDE.md §7), and the wording that explains why we ask. If the lawyer advises an opt-out, the planning chat brings it back to the owner.
- **Existing accounts:** the next time a teacher, coach or parent signs in, one screen lists their learners without an answer, one tap each; adults are asked for their own once. Until then they count as "not yet answered".
- **Changes:** the parent can change a child's answer; adults change their own; a teacher can correct a learner in their class.
- **Never guessed** from names or nicknames, and never imported from school systems (those bring surnames and ID numbers).
- Never shown to other learners. Never on certificates, badges or `/verify/`. Never sent to the AI helper.

**5.3 Class counts, only for classes with no enrolled learners**
Signed-out teachers using paper only (no learner accounts) can enter **class counts** (for example 14 girls, 12 boys) with "I taught this". Reports add these to the enrolment answers.

**5.4 Consent and notices**
- The enrolment notice and parent consent (M5) add one line saying that gender is asked for everyone and the age band where the grade doesn't give it, used only for counts in reports, and never shown with a name.
- The privacy page lists both, why we ask (to show who the platform reaches, so it can be funded and kept free) and the legal basis (consent; statistics in the public interest for counts).
- People check: a lawyer reviews the wording and the required gender question (female or male only, no opt-out) (with the voice consent wording; it doesn't block the build, but must be done before go-live).

## 6. Configurable reports (owner decision 4)

Back office → **Reports**:
- **Report builder:**
  - **Measures:** picked from the catalogue (§3).
  - **Splits:** up to two at a time (for example grade × gender).
  - **Filters:** user type, province, quintile, area, language, phase, lesson, grade, age band, gender.
  - **Period:** a month, a term, a year, or custom dates.
  - **Comparison:** the same period last year, or before and after.
- **Scopes:** named groups of schools, clubs and programmes, so a funder sponsoring 20 schools gets a report on just those. Family groups and personal learners appear only as totals by province.
- **Audience templates:** ready-made starting points (school, department, funder, investor, public, team), each editable and saved as a report.
- **Output:** on screen, PDF (with the Robots For All look and a "how we count" page) and CSV, in any site language.
- **Saved reports:** named, with an owner; can be re-run with a new period. Scheduling (monthly email to the team) comes later.
- **Small groups hidden:** any cell under the **minimum group size** shows "fewer than 10". The back office can raise the minimum, never set it below 10. The builder also refuses split and filter combinations that would narrow below it (for example one school × gender × age band).
- **Who can use it:** admins and a new **reports** role (least privilege: reads aggregates only, never raw records).

## 7. Public impact page

`/impact/` on the front office:
- Totals and a few charts: learners reached, prints, provinces, quintiles, girls and boys, languages, lessons, learning gain.
- It is built from a **snapshot**: in the back office, an admin publishes a chosen report as `content/site/impact.json` through the normal pull-request review, so the page stays static, fast, offline-capable and reviewed.
- The same small-group rule applies. A "How we count" section explains the measures and what isn't counted.

## 8. Technical architecture

- **Raw data stays where it is** (M5 records, observations, sheet codes). New raw data: the profile fields in §5, school and club attributes, `taught` entries, check scores, confidence answers, and print events.
- **Print events** go through an insert-only, rate-limited database function, allowed through the `/db/` proxy (ADR-0017). It takes only the fields in §4.2. Events are rolled into daily counts every night and then deleted (kept at most 2 days).
- **Aggregates:** a nightly job (Supabase scheduled function) builds `stats_daily` tables by measure, date and the split keys. **Aggregates hold no account ids.** Reports read only aggregates, so the reports role never sees a person.
- **Small-group suppression** runs when a report is built, not only when it's displayed, so CSV and PDF downloads are covered too.
- **Running cost** and **incidents** are entered by hand in the back office (monthly).
- **No new dependencies** expected. Charts are server-rendered SVG in the back office; the public page uses the same SVG built at build time.
- **ADR:** ADR-0020 *Impact statistics: aggregates only*, recording the print counter, nightly aggregation, deletion of raw events, and minimum group size.

## 9. Security, privacy and child safety (threat notes)

| Risk | Mitigation |
|---|---|
| Re-identifying a child from small groups (one girl, Grade 5, one rural school) | Minimum group size 10, applied when the report is built; builder refuses narrow combinations; family and personal learners only as provincial totals |
| Reports role misused to look at people | Reads aggregates only (row-level security); every report run logged in the audit log |
| Print counter used to track people | No ids, cookies or IPs; raw events deleted within 2 days; can be switched off in site settings |
| Fake counts inflating impact (spam on the counter or "I taught this") | Rate limits; anonymous "I taught" counts reported separately from signed-in ones; outliers flagged for the team |
| A required question putting families off, or collecting more than needed | The reason given on the form ("so we can show who we reach and keep it free"); lawyer review before go-live; the owner decides again if the lawyer advises an opt-out |
| Gender or age leaking with names | Never shown with names, on certificates or to the helper; fields not in any export of raw data |
| Funders over-reading numbers | Each PDF has a "How we count" page with what isn't counted (paper use without "I taught", offline use not yet synced) |
| Consent for new fields | Optional fields, parent or teacher consent line, lawyer review (people check) |

## 10. Out of scope (later)

- Funder logins to live dashboards.
- Scheduled report emails.
- Case-study collection (consent forms, photos are never collected).
- Comparing with national results.
- Street-level or home locations, ever (§4.5 stops at suburb; points only for schools and centres with 10 or more).

## 11. Acceptance criteria

- [ ] Every measure in §3 has a definition, source and allowed splits, and a unit test on its computation.
- [ ] Prints are counted from buttons and browser print, offline-queued, with no ids stored (unit and e2e, including offline).
- [ ] "I taught this to N" records counts for signed-in and signed-out teachers (e2e).
- [ ] Every enrolment form requires a gender answer (female or male only; no opt-out); existing accounts are asked once at the adult's next sign-in; answers are editable by the right adult and absent from certificates, the helper and raw exports (unit, e2e).
- [ ] The report builder makes, saves, re-runs and exports reports (PDF, CSV) in a chosen scope (e2e on the back office).
- [ ] A cell under 10 shows "fewer than 10" on screen, in PDF and in CSV; the minimum can't be set below 10 (unit).
- [ ] The reports role can't read raw records (database test on PGlite).
- [ ] `/impact/` builds from a reviewed snapshot and works offline (e2e).
- [ ] People checks (test plan): lawyer reviews consent wording; a funder and a principal read a sample report for clarity.

## 12. Work plan

One PR per step; ⏸ marks a stop for review.

1. **IR-1: who.**
   - Gender required on every enrolment form (class, club, family group, personal learner, teacher, coach and parent accounts), with the once-only prompt for existing accounts; age band where the grade doesn't give it (§5).
   - School and club attributes (province, quintile, area); province for family groups and personal learners; user type worked out from existing data.
   - The consent and privacy wording; the migration.
   - *Built (2026-12-02, migration 0037):* `gender` (male, female) on learners, pending enrolments and adults; `age_band` on learners (5–6 … 16–17) and adults (18–24 … 50+); `province` on adults; `quintile` (schools only) and `area` (urban, township, rural, farm) on organisations, set by the organisation's admin, a coach verifier or support with `set_organisation_place`. The forms: enrol through a class link, a school's list (one tap per row, sent with the name to the certificate service and kept on the pending row), a family child (with a required age band) and a personal learner. Adults answer for themselves in the once-only prompt on the account page (which also lists every learner they may answer for: their children and their class learners), then change it under "About you"; a parent changes a child's answers under the child. The family's province is the parent's own province (`adults.province`); a personal learner's is the adult's. User type is worked out in two views, `learner_kinds` and `adult_kinds` (readable by the server only, for IR-3). Gender can't be read back with a learner's row (column grants); `learner_who` serves only the child's parent or teacher. The notice version is 1.1 (`enrol_notice_counts`); the privacy page has a "Counting who we reach" section. People check B90 (lawyer).
   - The print counter (§4.2), with an offline queue and a site setting to switch it off.
   - "I taught this to N", with class gender counts for signed-out teachers; answer sheets returned.
   - *Built (2026-12-02, migration 0038):* `count_prints` (at most 20 events a call; a queued event keeps its day, up to 2 days back; a bad event is skipped) into `print_events` (item, kind, language, grades, day, and only "learner" or "adult" as who: the browser always calls it signed out, so a print can never be tied to an account; the finer user types of §4.1 are not sent). `record_taught` into `taught_counts`: signed in, only a teacher or coach of a class, as their own record without girls and boys; signed out, anonymous with optional grade, province, girls and boys. Both share a per-minute limit (`counter_minutes`, 600 calls). Nobody can read either table; IR-3 aggregates them. On the site: `PrintCount` marks the lesson, slides, answer sheet, template (and its download) and Junior mission sheet pages, counted on `beforeprint` (so both the Print button and the browser's own print count once), queued on the device (`rfa-print-queue`, at most 100) and sent when online. "I taught this" is at the end of every lesson page (hidden for a learner signed in on the phone), queued offline too. Site switch `counting` turns both off. Answer sheets returned are already recorded (`sheet_records`); IR-3 counts them. People check B91.
3. **IR-3: aggregates.** The nightly job, `stats_daily`, deletion of raw print events, the reports role, small-group suppression, ADR-0020.
   - *Built (2026-12-02, migration 0039, ADR-0020):* `build_stats()` from the certificate service's daily job writes `stats_daily` (measure, day, item, kind, language, grade, province, quintile, area, gender, age band, user type, value). Measures now: `prints`, `lessons_taught`, `taught_learners` (girls, boys and not given), `answer_sheets_returned`, `badges_awarded`, `teacher_observations` (seen), `active_learners` (per month), `adults_active` (per month, kind teacher, coach or parent), and the daily snapshots `learners_enrolled` and `organisations` (kind, province, quintile, area). A learner's age band is their own, else from their grade (R: 5–6, 1–3: 7–9, 4–6: 10–12, 7–9: 13–15, 10–12: 16–17); their province is the school's or club's, else a parent's, else their own (personal learners). `stats_cells()` is the only way to read them: the `reports` role or owners, minimum group size 10 with one extra cell hidden when only one would be, every run in the audit log. The other catalogue measures (§3) come with the features that record them (learning gain IR-5, teacher training TPD, cost and incidents IR-4).
4. **IR-4: report builder.** The measure catalogue, builder, scopes, audience templates, saved reports, PDF and CSV, running cost and incident entry.
   - *Built (2026-12-02, migration 0040):* back office → **Reports** (`apps/admin/src/pages/reports/`, the `reports` role and owners). The catalogue (`lib/reports.ts`) holds the ten measures IR-3 computes, each with its definition and allowed splits; the rest of §3 is listed as "not yet available" until its feature exists. Up to two splits, filters (phase from the lesson id, and every split), a scope, a month, term (calendar quarter), year or custom dates, and "compare with last year". Measures that count people run once per month and show each month. Six audience templates; saved reports re-run from a link with a new period. CSV (plain numbers, "fewer than N" for small groups) and a printable view with a "How we count" page, saved as PDF from the browser (no PDF library). Scopes hold schools and clubs only; counts now carry their school or club (never a family or personal learner); a scope of fewer than 3 can't be split by gender or age band. Owners set the minimum group size (never below 10, audited) and enter each month's running cost and safety incidents. People check B92.
5. **IR-5: checks.**
   - Before-and-after checks on `p2-mcu-01`, then one Phase 1 lesson and one Junior mission set.
   - The teacher confidence check.
   - *Built (2026-12-03, migration 0041):* lessons take an optional `checks` (3–5 questions, 2–4 choices, the right one counted from 0; translations carry the words, answers stay in English). AI-drafted checks on `p2-mcu-01` and `p1-crank-01` (with the isiZulu draft), waiting for review with their lessons. The lesson page shows the check before the steps ("Quick check before you start") and again after them; it is marked on the phone and kept there (`rfa-checks`) for the learner signed in on the phone, and nothing is sent from the lesson page. When that learner records the lesson's answer sheet, the record carries `check_total`, `check_before` and `check_after`. Nightly, `learning_gain` counts learners with both scores as better, same or worse by lesson; the scores themselves never leave the record. Teacher confidence: `confidence_due` offers the two questions to teachers and coaches of a school or club class in a term's first six weeks ("start") and from its ninth week ("end"); one answer or "Not now" per moment, so never more than twice a term; counted nightly as `teacher_confidence` (start or end, question, low, middle or high). Both are in the report builder. The Junior mission set check is IR-5b. People check B93.
   - *Built (2026-12-03, IR-5b, migration 0042):* a Junior lesson can name 3–5 other missions as its `junior_check`. The lesson page lists them (their printable sheets are the pictures: no words to read) and tells the teacher to show them to the class before Predict and again after Make. Children answer by pointing. On the Junior teacher page, **Record a picture check** takes the class, lesson, before or after, and date, then a score (0 to the number of missions, or "not done") per learner by nickname. Scores are saved on the phone first, like observations, and sent when online (`record_junior_check`, class staff only). Nightly, the latest before and after of the same length count in `learning_gain` with the answer-sheet checks. Starting with `j-tap-01` (Grade R: where it stops, shortest way, wrong arrow), AI-chosen, waiting for review with the lesson. People check B96.
6. **IR-6: public impact page** `/impact/` from a reviewed snapshot.
   - *Built (2026-12-03):* `content/site/impact.json` holds `{ "snapshot": null }` until the first one is published, and the page then says the figures are coming. In Reports, an owner runs a report and presses **Publish to the impact page**: it must cover everyone (no scope or filters, no comparison), use at most one split from province, quintile, area, gender, age band, grade, language or kind (kind only where every kind has words: organisations, adults, learning gain, prints), and only measures the page has words for (not teacher confidence). People counted per month show the period's last month. The snapshot keeps hidden cells hidden (null) and is checked on both sides (`packages/settings/src/impact.ts`): no number under the minimum group size, no value without words. It is opened as a pull request; merging it publishes. The page shows totals as cards, each split as a bar chart (plain SVG, built at build time, numbers as text), a "How we count" section with the shown measures' definitions and what isn't counted, and is in the offline app shell and the footer. People check B95.
7. ⏸ **Owner review** of the reports.
8. **IR-7: where active users are** (§4.5, IR-30 to IR-35): count once per period at sign-in and sync from the request's country, region and city (nothing stored but the count and a *counted in <period>* flag); suburb from the user's site; measures, report builder filters, a province map and site points with the minimum group of 10; tests that no IP or area is stored per person.
9. **IR-8: devices, use and hardware** (§4.6, IR-36 to IR-41): the daily device batch (visited, active, registered; lesson and tool use; learning actions); boards by type with the monthly scrambled distinct count and its deletion; expansion boards by driver, confirmed by the chip on live connections; measures and report filters; tests that no board ID, device ID or area is stored with a person and that each month's code and scrambled values are deleted.

## 13. AI · 14. Revenue · 15. Risks · 16. Owner actions

**AI**
- Later: the back office drafts a funder report's summary paragraph from the aggregates (never from raw data), reviewed before sending.

**Revenue**
- Strong, honest impact numbers are what CSI budgets, foundations and the education department fund.
- School dashboards (CLAUDE.md §2.6, a paid add-on) can reuse the builder for a school's own scope; core reports stay free.

**Risks**
- **Undercounting paper use.** Mitigation: the print counter and "I taught this" (§4.2), and saying what isn't counted.
- **Funders wanting individual stories or data.** Mitigation: stories only with consent; data only as counts.
- **Small numbers early on.** The minimum group size hides a lot at first. Mitigation: report national totals until groups grow.

**Owner actions**
- Enter monthly running costs once IR-4 is built.
- Choose the first scopes (sponsor programmes) and audience templates.
- The lawyer review of the consent wording (with the voices wording).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version from the owner's brainstorm: all users covered, prints by lesson and grade, optional gender and age band, reports configurable in the back office; public page, downloaded reports and before-and-after checks as recommended; approved |
| 0.2 | 2026-11-29 | Owner decision: gender is a required question on every enrolment form, answered once ("prefer not to say" kept as an answer); existing accounts asked once at next sign-in; class counts only for signed-out, paper-only classes |
| 0.3 | 2026-11-29 | Owner decision: "prefer not to say" removed; the lawyer confirms the required question before go-live |
| 0.4 | 2026-11-29 | Owner decision: gender choices are female or male only |
| 0.5 | 2026-11-29 | Owner decision: the same two labels, Male and Female, on every form |
| 0.6 | 2026-11-29 | Owner: teacher training measures (enrolments, completions, pass rates, modules, certificates, SACE points, follow-up, feedback, learners reached through trained teachers) |
| 0.7 | 2026-12-02 | IR-1 built: build note under §12 step 1 (family province from the parent's own; user type from views) |
| 0.8 | 2026-12-02 | IR-2 built: build note under §12 step 2 (prints sent signed out with only a learner/adult hint) |
| 0.9 | 2026-12-02 | IR-3 built: build note under §12 step 3 (measures, age band from grade, province fallback) |
| 0.10 | 2026-12-02 | IR-4 built: build note under §12 step 4 (terms as calendar quarters, PDF from the printable view) |
| 0.11 | 2026-12-03 | IR-5 built: build note under §12 step 5 (checks on two lessons, teacher confidence; Junior check moved to IR-5b) |
| 0.12 | 2026-12-03 | IR-6 built: build note under §12 step 6 (publishing rules, page layout) |
| 0.13 | 2026-12-03 | IR-5b built: build note under §12 step 5 (Junior picture check) |
| 0.14 | 2026-12-04 | Competition measures built (competitions CPT-6, §3 Engagement): ten measures in the catalogue, anonymous competition view counts |
| 0.16 | 2026-12-09 | Newsletter measures built (newsletter NL-d2, §3 Engagement): four measures, anonymous archive view counts |
| 0.15 | 2026-12-05 | Parent measures built (parent engagement PE-f3, §3 Engagement), replacing `whatsapp_replies`: ten measures, anonymous Try at home page counts |
| 0.17 | 2026-12-10 | Community project library measures built (project library PL-e3c, §3 Engagement): six measures |
| 0.18 | 2026-12-10 | Community project library measures (project library PL-d3, PL-11): `library_published` by phase, plus `library_shared` and `library_built` |
| 0.21 | 2026-12-20 | Learn your way measures built (LW-c5, LW-20, migration 0316): `lw_view` (learners by way into lessons, their choice else their default, and adults who chose one), `lw_start_level` (the quiz or test-out level), `lw_path_learners` (learners in groups on a path, by kind of organisation) and `lw_lessons` (answer sheet records by lesson, way and kind of organisation), once a month; the minimum group size applies to every cell |
| 0.20 | 2026-12-16 | Read to me plays built (voice VO-b2, VO-12): `voice_plays`, one per page read, counted anonymously on the phone and sent signed out, by item, voice (recording or phone), language and learner or adult |
| 0.19 | 2026-12-16 | Inventory measures built (inventory IN-c4, IN-12): `inventory_kits` (kits held, not broken, by source, so sponsored kits can be set against all kits) and `inventory_organisations`, once a month; kits held in foundation reports too. An individual adult's My inventory is never counted |
| 0.21 | 2026-12-20 | §4.5 where active users are (owner): counts by country, region and city from the request's IP area, read and dropped; suburb only from a user's site; never street level; minimum group 10; IR-30 to IR-35, IR-7 |
| 0.22 | 2026-12-20 | §4.6 (owner): devices not signed in (visited, active, registered), lesson and tool use, learning actions, boards by type with a monthly scrambled distinct count, expansion boards by driver; IR-36 to IR-41, IR-8 |
| 0.23 | 2026-12-21 | IR-7a built (IR-30 to IR-32): behind a new `place_counts` legal switch, off. Adults are counted in `touch_adult` from the `x-rfa-area` header the `/db/` proxy sets from Cloudflare; learners by the sign-in service after a sign-in. Counts go live into their own count-only table, `place_counts`, rather than `stats_daily` (whose cell key has no place columns); IR-7b reads them into the report builder with the minimum group of 10. Only `place_counted_month` is kept against a person. |
| 0.24 | 2026-12-21 | IR-7b1 built (IR-34): Reports → *Where active users are* reads `place_counts` one month at a time, split by up to three of country, region, city and user type, labelled *approximate*. Groups under the minimum are merged into "other"; if "other" is still under the minimum, the next smallest groups join it, so no small group can be found by subtracting. Suburbs, the map and the public page follow in IR-7b2. |
| 0.25 | 2026-12-21 | IR-8a built (IR-36, IR-37): behind a new `use_counts` legal switch and site switch, both off. The phone keeps a note in its own storage (the month it was counted, active and registered flags, the lessons and tools counted today) and sends new events signed out; `count_use` adds them to `use_counts` (day or month, measure, item, signed in or not, area) with no account, device or time. *Registered* counts a phone the first time someone signs in on it after it was seen signed out. Learning actions (IR-38) are accepted by the server and wired into the tools in IR-8b; boards IR-8c; reports IR-8d. |
| 0.26 | 2026-12-21 | IR-8b built (IR-38): the tools call `countAction` for program runs (a run tapped in the simulator), boards flashed (micro:bit, Pico, ESP32), live board connections and their first sensor readings (lab serial window, AI Lab), robot-world missions finished, lab circuits meeting every goal and AI models trained; the simulator counts as a tool once a day. Each is one anonymous event, sent together after 30 seconds, only while the page carries the `use_counts` marker. *Sensor readings shown* counts once per connection, not per reading. |
| 0.27 | 2026-12-21 | IR-8c built (IR-39, IR-40): `count_boards` counts flashes and connections by controller and a micro:bit flash by its robot profile's driver; the phone scrambles the board's ID with `board_month_code()` (SHA-256, the first 32 hex characters) and sends it once a month per board; `board_seen` holds the scrambled values only until the first count of the next month, which moves the distinct numbers into `board_counts` (`boards_in_use`, `expansion_boards`) and deletes the values and the code. A scrambled value queued in one month and sent in the next is dropped. Expansion pairs are *chosen only* until the chip check (IR-8c2). |
| 0.28 | 2026-12-21 | IR-8d1 built (IR-41): `use_cells(measure, month, splits, filters)` reads one month of one measure from `use_counts` and `board_counts`, split by the measure's own columns (lesson, tool or action, signed in or not, board, driver, chip found, country, province or state, city); `hardware_share` compares programs sent to a board with runs in the simulator; small groups merge into "other" as for the place counts; every run is audited. Reports → Devices, use and boards shows it with a CSV. The public page totals wait for IR-8d2. |
| 0.29 | 2026-12-21 | IR-7b2a built (IR-33, IR-34): organisations keep a site's city and suburb (no digits, so never a street address), set by a coach verifier, support or the organisation's admin and audited; when `count_place` counts a person for the month it also counts them once at each school or club they belong to that has a suburb (`active_users_site_suburb`, with the site's province); `place_cells` takes the measure and a suburb split. A person is counted at a site only in a month they are counted by place (the `place_counts` switch and an area). |
| 0.30 | 2026-12-21 | IR-8d2 built (IR-35, IR-41): `build_place_use_stats` puts `active_users_place`, `devices_active`, `devices_visited`, `lesson_opens`, `tool_uses`, `hardware_share`, `board_flashes` and `boards_in_use` into `stats_daily` each night for this month and last month, with Kind as the country (lower case) and Province only when the region is one of South Africa's nine provinces; User type is learner or adult for people, and account or anonymous for devices and use. The report builder offers all eight, and the public page can show active users and devices, as a total or by province. |
| 0.31 | 2026-12-21 | IR-7b2b1 built (IR-35): Reports → *Where active users are* shows South Africa's nine provinces shaded by active users in the month, read from `place_cells` split by region (the same minimum and merging into "other"); a province under the minimum or merged shows grey with *fewer than 10 or not known*, never a number; every province also listed in words. Outlines from Natural Earth's 1:10m admin-1 provinces (public domain), simplified to about a pixel, no words, in `apps/admin/src/lib/za-provinces.ts` (made by `scripts/za-provinces.py`). Site points, foundation centres' suburbs and the public country split stay in IR-7b2b2 |
| 0.33 | 2026-12-21 | IR-8c2 built (IR-40): the chip check on live connections. The AI Lab's sensor sender (`rfa_ai.py`) prints the I2C addresses on the board's pins once a connection (`rfa-i2c:64,112`, numbers only). The phone matches them to a published robot profile's `detect` addresses: all of them, the most specific profile, none on a tie. It queues the connection with that profile and `confirmed`. `count_boards` (migration 0352) now takes a profile on a connection only when it is confirmed; such a note joins the month's distinct pairs only, never an expansion flash or a second connection. No profile lists chip addresses yet, so nothing is confirmed until a chip-driven board is added (EL-j3). |
| 0.32 | 2026-12-21 | IR-7b2b3 built (IR-35): `active_users_place` and `devices_active` may go on the public page split by kind, which for them is the country's two-letter code (`COUNTRY_KIND_MEASURES`); the page heads them *by country* and names each country in the page's language with `Intl.DisplayNames` (isiZulu included), so there is no country list to translate; a key that isn't two letters fails the build and is left out when publishing |
| 0.34 | 2026-12-23 | AP-b3 built (access and profile AP-6a): an adult who answered the age screen gets the age band worked out from the kept birth year and month (§5.1, migration 0395), refreshed before every nightly stats run; the age_band split covers them as before |
| 0.36 | 2026-12-31 | IR-7b2b2a built (IR-35, owner 2026-12-30): with *At their school or club*, the province map also shows a dot for every suburb with 10 or more active users at its schools and clubs, drawn at the suburb's centre from a places table kept in the back office (`apps/admin/src/lib/za-places.ts`, made once by `scripts/za-places.py` from the GeoNames South Africa extract, CC BY 4.0, credited under the map), rounded to a map pixel (about 3 km), never at a site; nothing is looked up outside the back office. A suburb's name is matched in its province (accents, case and apostrophes ignored; a suburb listed only in sections, such as Umlazi, takes a section), the one nearest its city when the name is in more than one place; a suburb not in the table is drawn at its city's centre, and a city not in the table isn't drawn, each said in the list under the map. Foundation centres' suburbs on their own map follow in IR-7b2b2b (centres have no suburb yet). |
| 0.37 | 2026-12-31 | IR-7b2b2b1 built (IR-33, IR-35; migration 0578): foundation centres keep a city and suburb (no digits, so never a street), set by the foundation's admin in the Foundation console (or a coach verifier or support) and audited; when `count_place` counts a person for the month, a learner in a centre's class or an adult on its staff is also counted once at the centre's suburb, in the platform's `active_users_site_suburb` (the back office's *At their school, centre or club*) and in `active_users_centre_suburb`, which keeps the foundation's id; `foundation_place_cells` gives the foundation's admin its own centres' suburbs for one month with the minimum group and merging into "other" (impact reports module, the daily run limit, audited), shown as *Where your members are* in the console's impact report. The map with points for the foundation follows in IR-7b2b2b2 (the places table lives in the back office today). |
| 0.38 | 2026-12-31 | IR-7b2b2b2 built (IR-35): the places table, the province outlines and the finding of a suburb's centre move from the back office to a public package, `packages/places` (the back office keeps only its English words), so the Foundation console can use them. *Where your members are* gets *Show on the map*: the province outlines and a dot at the centre of each of the foundation's suburbs with 10 or more members (the cells of `foundation_place_cells`, so "other" and groups under 10 never get a dot), each also listed in words, with the GeoNames credit. The table (about 100 KB compressed) is its own chunk, `zaplaces`, fetched only on that tap, never in the service worker's install download, with its own size budget in CI. |
| 0.35 | 2026-12-24 | Modules MOD-g4s built: the public page (§7, IR-6) is a sub-switch of the impact reports module (`impact_reports.public_page`, site switch `impact_page`, on; migration 0429); off, `/impact/` says so and shows no figures and the footer link goes; the published snapshot and the back-office reports stay |
