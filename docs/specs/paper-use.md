# Spec: Paper use and work done on paper

> **Version:** 0.3 · **Date:** 2026-12-06 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-06: "Go ahead"); details below are Claude Code's draft for the owner to adjust
> Depends on: impact reporting (`docs/specs/impact-reporting.md` §4.2: the anonymous print counter, `stats_daily`, the back-office report builder), formal assessment (`docs/specs/assessment.md`: task prints, the teacher file, record sheets, marks on paper evidence), answer sheets, Junior observations, the submission kit (Collect).

## 1. Purpose

Owner (2026-12-06): *anything marked or recorded offline must be recorded somewhere in the platform, so a report can be drawn. These statistics feed our reports: how much paper is used (nature conservation), and data for considering moving paper to online. This gives us good visibility.*

Two things are measured:

1. **Paper used**: every print and download counted in **sheets of paper**, not only as a print.
2. **Work done on paper**: every piece of work marked, recorded or handed in from paper is already entered in the app (marks, answer-sheet codes, observations, Collect photos). Reports count it beside the same work done on screen, so the share that is still on paper, and what moving it online would save, can be seen.

## 2. Scope

In: sheets on every counted print (lessons, slides, answer sheets, templates, Junior mission sheets) and on formal assessment prints (learner and staff copies of a task, the teacher file, the record sheet, the SA-SAMS capture sheet, the moderation pack); copies for a task printed for a class; paper and screen measures in the report builder; environmental estimates from factors the owner sets; a school's own *Paper and online* view.
Out: anything about a person (who printed, which learner worked on paper); printer or ink tracking; guessing what people print outside the app.

## 3. Journeys

- **A teacher prints a task for the class.** *Print the learners' copy* asks *How many copies will you make?* (the class size filled in). The print counts as that many copies of the task's sheets for the school.
- **A DH prints the teacher file.** It counts as the file's estimated sheets for the school.
- **Anyone prints a lesson handbook.** It counts anonymously, as today, now with its estimated sheets.
- **The owner, a funder or the department reads a report.** *Paper sheets* by kind, language and month; *Work on paper* beside *Work on screen*; with estimates switched on, trees, water and CO₂ equivalents, each labelled as an estimate with its source.
- **A school's SMT** sees its own paper sheets this term and the share of formal tasks done on paper, with what moving each kind online would save.

## 4. Requirements

| ID | Requirement |
|---|---|
| PU-1 | Every counted print carries **sheets** (A4 pages, 1–200) and **copies** (1–200, default 1). Known layouts give exact sheets (an answer sheet, a template sheet and a mission sheet are 1; slides are one per slide); flowing documents (handbook, task, teacher file) are estimated from their text on the device; PDFs count their pages. |
| PU-2 | Formal assessment prints are counted **for the school** (organisation only: no staff or learner id) through a signed-in call that checks the person is the school's staff. Kinds: `task_brief`, `task_staff`, `teacher_file`, `record_sheet`, `sa_sams_sheet`; the outside moderator's `moderation_pack` is counted anonymously. |
| PU-3 | A new measure **`paper_sheets`** (sheets × copies) by day, item, kind, language, who (learner or adult) and, for school prints, the organisation; in the report builder beside `prints`. Prints made offline are queued and keep their day, as today. |
| PU-4 | **Work on paper and on screen** (measures `work_on_paper`, `work_on_screen`, by kind, per learner): `answer_sheet`: answer-sheet codes typed in from paper (paper only for now: there is no on-screen answer sheet); `formal_task`: formal marks with no hand-in (paper work) against marks on a hand-in; `hand_in`: Collect hand-ins (the teacher photographing paper work) against learners' own hand-ins. Junior observations aren't split: the app doesn't record whether a teacher noted them on paper first. Counts only, no people; the report builder's minimum group size applies; rebuilt for the last 3 days each night. |
| PU-5 | **Environmental estimates**: in the back office the owner sets, per factor, a value, a source and a date: sheets per tree, litres of water per sheet, grams of CO₂ per sheet, and the share printed double-sided. Off (not shown anywhere) until a factor is set; every figure shown says *estimate* and names its source. |
| PU-6 | **Moving online**: the back office's *Reports → Paper and online* shows, for a period, pages printed by kind, what moving them online would have saved in pages and sheets (and, with factors, trees, water and CO₂), and learner work on paper and on screen by kind with the share on paper. A double-sided page counts as half a sheet. Answer sheets have no on-screen version yet; the page says so. |
| PU-7 | **School view**: under *Sign off marks*, the SMT sees *Paper and online* for its school: pages printed this year by kind and the share of formal work on paper, with PU-6's savings. |
| PU-8 | The public `/impact/` page may show `paper_sheets` (*Pages printed*, in total or by the anonymous print kinds) once the owner includes it in a reviewed snapshot (impact reporting IR-6). The environmental estimates stay in the back office and the school view for now; showing them on `/impact/` waits until the owner has set the factors and asks for it. |

## 5. Non-functional

No new dependency; counting adds no request when offline (queued). Counting stays behind the existing `counting` site switch. Words through i18n.

## 6. Technical

`print_events` gains `sheets`, `copies` and `organisation_id`; new `print_kind` values; `count_prints` reads sheets and copies; a new `count_school_prints` for signed-in school staff. A trigger adds each event's sheets × copies to `stats_daily` as `paper_sheets` the moment it arrives (the existing daily build still rolls up and deletes the raw events). PU-4 measures are added to the daily stats build (`build_paper_work_stats`, migration 0099). Migration 0100: `paper_factors` (owner-only `set_paper_factor`, `clear_paper_factor`, audited; `paper_factor_list` for anyone signed in), `paper_summary` (reports role; work counts under the minimum group size hidden) and `school_paper` (the school's SMT). The estimate arithmetic is shared (`apps/web/src/impact/paper.ts`).

## 7. Privacy

No person is stored with a print: anonymous prints as today; school prints only with the organisation. Work-on-paper counts are counts. Threat: a school's count could reveal one teacher's habits in a one-teacher school; school views are only for that school's SMT, and reports keep the minimum group size for cells of people (sheets are not people, so not suppressed).

## 8. Acceptance

- [x] A handbook, answer sheet, template, slides, mission sheet, task copy, teacher file, record sheet and SA-SAMS sheet each add their sheets (× copies) to `paper_sheets`.
- [x] Offline prints count on their own day once sent.
- [x] `work_on_paper` and `work_on_screen` appear in the report builder (PU-2 step).
- [x] No estimate shows until the owner sets its factor with a source.

## 9. Work plan

- **PU-1: sheets on every print** (PU-1–PU-3): migration, browser counting with sheets and copies, school prints for formal documents, `paper_sheets` in the report builder.
- **PU-2: work on paper and on screen** (PU-4): measures in the daily stats build and the report builder.
- **PU-3: estimates, moving online and the school view** (PU-5–PU-8).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | First draft from the owner's request; approved in principle |
| 0.2 | 2026-12-06 | PU-4 as built (PU-2): three kinds; Junior observations left out (no paper flag) |
| 0.3 | 2026-12-06 | PU-5 to PU-8 as built (PU-3): the back-office page, the school view from the start of the year, `paper_sheets` on `/impact/`; estimates on `/impact/` later |
