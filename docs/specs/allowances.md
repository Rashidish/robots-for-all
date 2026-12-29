# Spec: Allowances: what schools and clubs get free, and what they pay or are sponsored for

> **Version:** 0.5 · **Date:** 2026-12-28 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-26, planning chat)
> Builds on: modules, sub-switches and limits (`docs/specs/modules.md` §5.7, MOD-21 to MOD-32), packages (MOD-18, MOD-19), organisations and classes (M5), access tiers (`docs/specs/access-and-profile.md`), foundations, the funders register, impact reporting.

## 1. Purpose

Owner (2026-12-26): *"Robots For All is a business. It will need money to survive; it already has expenses and they will get larger."* Schools and clubs on the free version are limited in how many classes they can run; what they pay for (or a sponsor pays for) is more. Owner's default: **one teacher, one grade, up to 40 learners** per school, free. It must be configurable to a fine level in the back office, with as many options as possible, so the owner can change it as he learns.

**What stays free for everyone, always** (CLAUDE.md §2.6): lessons and the library, templates and sheets, the editor, simulator, labs and libraries, Junior, AI Lab, the Python pathway, the coding adventure and Nuggets, teacher courses, registering, and learners and families on their own. Only the **size** of a school's or club's teaching on the platform is limited.

## 2. User journeys

- **Teacher at a school on the free version:** registers the school (verified, EMIS number), makes one class for one grade, adds up to 40 learners, and teaches with everything in core learning, including progress and badges.
- **Second teacher at that school:** asks to make a class; sees *"Your school's free class is in use"* with **Upgrade** (the school's admin) or **Ask a sponsor** (a request to our back office for matching with a sponsor).
- **School admin:** sees the allowance and what's used (*1 of 1 teachers, 1 of 1 grades, 34 of 40 learners*), upgrades to a package, or receives a sponsored package.
- **Sponsor (CSI or foundation):** sponsors a set of schools (for example all grades at 20 no-fee schools for a year); those schools get the package for the term of the deal; the sponsor gets the impact report for them.
- **Owner:** in the back office changes any allowance at any level, previews who it affects, saves with a reason.

## 3. Requirements

### 3.1 The allowance

| ID | Requirement |
|---|---|
| AL-1 | **Allowances are limits** in the module register (MOD-22) on the *Classes, progress and badges* module, so they use the same checks, levels, bounds, preview, audit and usage screens. The module stays core; only its size is limited. |
| AL-2 | **The limits:** teachers per organisation; grades (or grade bands for clubs) per organisation; teachers per grade; classes per teacher; learners per class; learners per organisation; which grades may be chosen. Each has floor and ceiling bounds in code. |
| AL-3 | **Platform default (owner, 2026-12-26):** a school gets **1 teacher, 1 grade, 1 class, 40 learners**; a club gets **1 coach, 1 grade band, 1 class, 40 learners**. Families and personal learners have no allowance (unchanged). Foundations' centres follow their licence (foundations spec). |
| AL-4 | **Allowances apply per organisation**, which must be verified: a school by its EMIS number, a club by our verification; one EMIS number, one school (refused in the database otherwise). |

### 3.2 Levels (as many options as possible)

| ID | Requirement |
|---|---|
| AL-5 | **Levels**, from widest to narrowest: platform; kind of organisation (school, club, foundation centre, event organiser); school type (no-fee or fee-paying, quintile 1 to 5); province; district; package; sponsor deal; one organisation (an exception, with a reason and an end date). |
| AL-6 | **Which value wins:** the most specific level that is set (an exception over a sponsor deal over a package over district, province, school type, kind and platform), always inside the bounds in code. An organisation's own admin can narrow inside it (for example cap a class at 30), never widen (MOD-24). |
| AL-7 | **Time:** any value at any level can have a start and end date (a trial term, a sponsored year), and a **grace period** after it ends (default 30 days) before the lower value applies. |
| AL-8 | **Term moves:** a teacher may change the free class's grade at the start of a term (term dates are a setting); learners keep their progress. |

### 3.3 Reaching the allowance

| ID | Requirement |
|---|---|
| AL-9 | **Never a dead end (MOD-26):** nothing is deleted or locked when an allowance is reached or lowered. Learners already in a class keep it, their work and their progress; only **new** teachers, grades, classes or learners wait. |
| AL-10 | **Plain words** to the teacher and admin, with **Upgrade** (admins) and **Ask a sponsor** (anyone at the organisation; it creates a request in the back office, matched in the funders register). No prices are shown until the owner sets them (MOD-19). |
| AL-11 | **The server enforces** every allowance (MOD-25): making a class, adding a teacher or adding a learner past the allowance is refused by the database, not only the page. Offline, a class made on the phone waits and syncs only if allowed, with the reason shown. |

### 3.4 Back office

| ID | Requirement |
|---|---|
| AL-12 | **Allowances screen:** every allowance at every level, with *use the level above* or a value, a reason, start and end dates; built from the register (MOD-32). |
| AL-13 | **Preview before saving** (MOD-28): *"This change affects 214 schools; 12 are over the new value"*, with the list; a change that lowers a value for many organisations needs a second confirm. |
| AL-14 | **Usage report** (counts only, MOD-27): organisations at or over their allowance, by kind, school type, province and grade; requests to upgrade and to be sponsored. These show where to set prices and what to ask sponsors for. |
| AL-15 | **Sponsor deals:** a deal names the sponsor (from the funders register), the organisations or a rule (for example quintile 1–3 schools in one district, up to 20), the package or values, and the dates; the impact report for those organisations goes to the sponsor (impact reporting, groups of 10 or more). |
| AL-16 | Every change is in the **audit log** with the old and new value and a reason (MOD-30). |

### 3.5 Switch

| ID | Requirement |
|---|---|
| AL-17 | Allowances are behind the platform switch `allowances`, **off** until the owner turns it on; while off, classes behave as today (no limit). Turning it on applies to new classes only; existing classes are kept (AL-9). |

## 4. Acceptance criteria

1. With `allowances` on and the default values, a verified school can make one class of one grade with 40 learners; a second teacher, a second grade or a 41st learner is refused by the server with the plain-words message.
2. Lowering an allowance deletes and locks nothing (test).
3. A sponsor deal for a school raises its allowance for the deal's dates, then the grace period, then returns to the level above (test).
4. The most specific level wins, inside the bounds (test of every level).
5. An organisation's admin can narrow but not widen (test).
6. The preview shows the organisations affected before saving.
7. With `allowances` off, nothing changes (test).
8. Lessons, tools, Junior, AI Lab, Nuggets and the adventure, teacher courses and solo learners are never affected by any allowance (test).

## 5. Threat notes

- **Workarounds:** one school registering twice (EMIS unique), teachers making personal accounts to run a class (a personal learner can't add other learners; family groups keep their own size limit), many clubs for one school (club verification).
- **Trust:** what is free is published on the site and never shrinks below the platform default without the owner's decision recorded in the decision log.
- **Children:** an allowance never removes a learner's work or progress.

## 6. Work plan

- **AL-a:** the allowance limits in the register and database; the server's checks on class, teacher and learner creation; the `allowances` switch (AL-1 to AL-4, AL-9, AL-11, AL-17).
  - **AL-a1 (as built, migration 0538, public):** six limits on the accounts module in the register (`packages/modules/src/limits.ts`): `accounts.teachers_per_organisation`, `accounts.grades_per_organisation`, `accounts.teachers_per_grade`, `accounts.classes_per_teacher` (also set by the organisation's admin for one teacher), `accounts.learners_per_class` (also for one class) and `accounts.learners_per_organisation`, defaults 1, 1, 1, 1, 40 and 40. A *grade* is a class's grade band, or a club group's age range. A *teacher* is an adult on a class's staff (an admin who teaches no class is not counted). The platform switch `allowances` (`allowance_settings`, off; `set_allowances_on`, owner only with a reason, audited) is on Modules → Limits. While on, triggers on `classes` (insert, and a grade change for a term move), `class_staff`, `class_learners` and `pending_enrolments` refuse what is past the value in use, in plain words (error 54000), for schools and clubs only; waiting enrolments count towards learners, so a confirmed one always fits. Only inserts and grade changes are checked, so nothing already there is deleted or locked (AL-9). EMIS was already unique (migration 0010). Values follow MOD-24 for now (a level narrows the one above), so raising one school above the platform's value comes with AL-b's *most specific wins*.
  - **AL-a2 (as built, migration 0539, public):** *which grades may be chosen* (AL-2): a list of grade bands for the platform and for one school (`set_allowance_grades`, owner only with a reason, audited; *Modules → Limits → Grades a school may choose*). No list means every band; where both are set a band must be in both. While allowances are on, a school's new class, or a term move, outside the list is refused in plain words; classes already in a band taken off the list keep it (AL-9). Clubs choose a group's ages (LW-19), so the list is for schools. Fixed from AL-a1: a club's group is made as *mixed* and given its ages straight after, so it is checked as a grade when its ages are set, not when it is made (a second group of the same ages now fits one grade). The offline case (AL-11): classes are made on the page with a connection only (`create_class` through `/db/`, never queued on the phone), so every class reaches the database's check and the page shows its reason; if classes are ever made offline, the queued call is refused the same way.
- **AL-b:** the levels (school type, province, district, package, sponsor, exception) with dates and grace (AL-5 to AL-8).
  - **AL-b1 (as built, migration 0553, public):** `allowance_values` holds a value for one of the six limits at a level of AL-5: **school type** (`no_fee` for quintiles 1 to 3, `fee_paying` for 4 and 5; schools only), **quintile**, **province**, **district** (named as *province/district*; `organisations.district`, set by the organisation's admin or an owner with `set_organisation_district`, audited) or **one organisation** (a school or club, an exception, which must have an end date). Each value may have a start and an end date and a grace period after the end (default 30 days, 0 to 365, AL-7). While allowances apply (the switch on, a school or club), `module_limit_value` gives the six limits the most specific level that is set and live (exception, then district, province, quintile, school type; the last set at one level), which may be wider or narrower than the platform's and kind's value (AL-6), inside the bounds in code; the organisation's own values (the owner's organisation level, the admin's for one teacher or class) still only narrow (MOD-24). With none set, or the switch off, or any other limit, nothing changes. `set_allowance_value` and `clear_allowance_value` (owners only, a reason, audited with the old and new value, AL-16) and `allowance_values_list` are for the back office's screen (AL-d). Not yet then: the package and sponsor deal levels (AL-b2 and AL-e, both built since), term dates for term moves (AL-b3, AL-8), and a page for the district (with AL-d).
  - **AL-b2 (as built, migrations 0559 public and 0560 private):** the **package** level. A package that can be an organisation's (a tier or a plain package, never an add-on) may give any of the six allowances a value (`module_package_allowances`, private; `set_package_allowances`, owners only with a reason, audited as `allowances.package`; *Modules → Allowances → Packages*, `/modules/allowance-packages/`). The values reach the check as `allowance_grants` with source `package` and no dates, written again whenever a package's values or an organisation's package change (a trigger on `organisation_packages`), so the public check never reads a package table. `allowance_level_value` ranks them below an exception and a sponsor deal and above district, province, quintile and school type (AL-6).
  - **AL-b3 (as built, migration 0563, public):** term dates are a setting, `allowance_terms`: a list of the days terms start (up to 40) and how many days from each start a class may move (1 to 60, default 14), for the platform or one school or club with its own calendar (which replaces the platform's), set by an owner with a reason and audited (`set_allowance_terms`, `allowance_terms_values`; back office *Modules → Limits → Term dates for term moves*). While allowances apply and a school or club already uses every grade its allowance gives, a class moving to another grade (a school class's band, a club group's ages) is refused outside a term's first days with the next start in plain words (*"your class can move to another grade at the start of a term: the next term starts on 13 January 2027"*); a class made within the window may be put right at any time, and a school or club with room for another grade isn't held to term dates. No dates set means no term rule. Learners, work and progress stay with the class (AL-9). Schools now move a class themselves: `move_class_grade` for the class's own teachers and the school's admins, *Move to another grade* in the class console (clubs already set a group's ages). Choices made: the window is counted from each start; a school's own dates replace the platform's rather than adding to them.
- **AL-c:** the messages, *Upgrade* and *Ask a sponsor* requests (AL-10).
- **AL-d:** the back-office allowances screen, preview and usage report (AL-12 to AL-14, AL-16).
  - **AL-d1 (as built, migration 0554, private):** *Modules → Allowances* (`/modules/allowances/`, owners): every value set at AL-5's levels per allowance, with where, value, dates and grace, whether it is in use, not started, in grace or ended, its reason and when it was set; *Clear* with a reason. *Set a value* checks the form (`apps/admin/src/lib/allowances.ts`), then previews it with `allowance_value_preview` (the schools and clubs the level reaches, how many already use more than the new value, the first 50 by name, the value set there now and the platform's): *"This change affects 214 schools and clubs; 12 are over the new value"*. Lowering the value for more than one, below what is set there or (with nothing set) below the platform's, needs a second tick (AL-13). `allowance_used` counts use as the database's checks do. The platform's and kind's values stay on *Limits*. Not yet: the usage report (AL-d2, AL-14) and the requests to upgrade and be sponsored (with AL-c).
  - **AL-d2a (as built, migration 0555, private):** *Modules → Allowances → Usage* (`/modules/allowance-usage/`, owners): for each of the six allowances, how many schools and clubs are at it and over it, by kind, school type, province and grade (a school or club counts in each grade it teaches), counts only, no names (MOD-20). The allowance is worked out as the database's checks do while allowances are on (`allowance_for`), so the report also shows where schools and clubs would stand before the switch goes on.
  - **AL-d2b:** requests to upgrade and to be sponsored in the report, once AL-c records them.
- **AL-e:** sponsor deals and their impact reports (AL-15).
  - **AL-e1 (as built, migrations 0557 public and 0558 private):** *Modules → Allowances → Sponsor deals* (`/modules/allowance-deals/`, owners): a deal names the sponsor (an organisation in the funders register), a name, the allowance values it gives, 1 to 500 named schools and clubs, an end date (a start date optional) and a grace period (default 30 days); saved, changed or ended now with a reason, audited (AL-16). Saving writes `allowance_grants` (public: one value per school or club and allowance, with the deal's dates), which `allowance_level_value` reads at the sponsor deal level: below an exception for one organisation, above district, province, quintile and school type; where two live deals give one school a value, the larger applies, so one sponsor's deal never shrinks another's. Acceptance 3 is tested.
  - **AL-e2 (as built, migration 0561, private):** deals **by a rule**: instead of naming schools, a deal gives a rule (kind, school type, quintiles, province, district with its province; at least one part) and 1 to 500 places. The places go to **verified** schools and clubs that match, first verified first. Once in, a member keeps its place for the deal's dates, even if it stops matching (a sponsored class never shrinks because another school joined or a quintile was corrected); free places are filled when the deal is saved again or an owner presses *Fill free places* (`fill_allowance_deal`, with a reason, audited). Saving a changed rule keeps only the members that still match it. The members are kept in the deal's `organisation_ids`, so the grants, the check and the list work as for named deals; the list shows the rule in words, places taken and how many more match. A rule that matches no verified school or club yet is refused.
  - **AL-e3 (as built, migration 0562, private):** *Sponsor's impact report* on each deal makes (or brings up to date) the deal's own **report scope** (impact reporting IR-4: *Sponsor deal: <name>*, its schools and clubs) with `allowance_deal_report_scope` (owners) and opens the report builder with it: the funder template's measures, no splits, from the deal's start to today. The builder's rules apply as for every report: counts only, groups below the minimum size (10 or more) shown as *fewer than*, splits that would narrow a small scope to a few people refused. The scope follows the deal when its schools, clubs or name change, and stays when the deal ends, for the final report. Sending it to the sponsor is a person's step (a printed or downloaded report, or the Outbox).
- ⏸ **AL-f:** prices on packages (waits for the owner's pricing).
