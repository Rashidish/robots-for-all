# Spec: CAPS reference and AI-suggested CAPS links

> **Version:** 0.7 · **Date:** 2026-12-10 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-28)
> Depends on: lesson format (ADR-0004), back office review flow (`docs/specs/back-office.md`, `docs/specs/back-office-content-review.md`), Junior missions (`docs/specs/junior.md` FR-9), Machines topics. Seed lists: `docs/caps-foundation-codes.md` (R–3), `docs/caps-senior-codes.md` (7–9, gazetted), `docs/caps-intermediate-senior-codes.md` (4–6, 2021 draft).

## 1. Purpose

Every lesson, project, Machines topic, Junior mission and story should point to the **same CAPS codes, written the same way**. Today:
- lessons type free text in `syllabus_links`;
- Junior checks codes against a pattern hard-coded in `packages/sim/src/junior.ts`.

**Owner decisions (2026-11-28)**
1. Build a CAPS reference for **all grades, R–9**, used whenever lessons or projects are created, and updated when CAPS changes.
2. **AI suggests the CAPS links** for new content, as during development: it reads the content and picks matching codes. Following CLAUDE.md §8, a person confirms them before publishing.
3. Build now from the **2021 draft** CAPS for Grades 4–9 (`docs/caps-intermediate-senior-codes.md`). The owner uploads the gazetted versions **before go-live**, and the reference is updated then.
4. **Senior Phase gazetted (2026-11-29):** the owner uploaded the 2024 gazetted Senior Phase CAPS. It uses the **same codes as the Foundation Phase (C.1–C.7, R.1–R.7, D.1–D.10)** at higher levels, so `senior.json` comes from `docs/caps-senior-codes.md` and is not a draft. Only the Intermediate Phase (4–6) is still waiting for its gazetted version.

## 2. The reference (data)

One file per phase in `content/caps/`, checked at build:

```json
{
  "phase": "foundation",
  "grades": [0, 1, 2, 3],
  "source": "DBE CAPS Coding and Robotics, Foundation Phase (gazetted 2024)",
  "version": "2024",
  "updated": "2026-11-28",
  "codes": [
    {
      "code": "R.3",
      "area": "robotics",
      "summary": "A robot is made of parts, each with a purpose",
      "grades": [1, 2, 3]
    }
  ]
}
```

- `foundation.json` (R–3) comes from `docs/caps-foundation-codes.md`, which then becomes a page generated from the data.
- `senior.json` (7–9) comes from `docs/caps-senior-codes.md` (gazetted 2024, `"status": "gazetted"`): codes C.1–C.7, R.1–R.7, D.1–D.10, each with a summary **per grade** (`by_grade`), the **terms** each code is taught in per grade (`terms`), and the hardware and micro:bit blocks per grade as notes for editors.
- `intermediate.json` (4–6) comes from the Intermediate half of `docs/caps-intermediate-senior-codes.md`, built from the 2021 draft, marked `"status": "draft"` until the gazetted PDF arrives (owner action, before go-live). The draft doesn't number its topics, so it keeps our codes **`<strand>.<grade>.<term>`**, e.g. `RS.6.3` (strands AC, RS, IE, AS, plus PAT). The gazetted Intermediate CAPS very likely uses C/R/D like the other phases; if so, every Grade 4–6 tag is re-mapped then.
- **A code means something different in each phase** (C.2 in Grade R is arrows; in Grade 9 it is block code with conditions), so the checker always reads a code with the item's grades. An item spanning two phases (e.g. Grades 6–7) must use codes valid in both, or list them per phase.
- **Go-live check:** every build warns while any phase is still `"status": "draft"`; the go-live build (`CAPS_GO_LIVE=true`) and `npm run go-live-check` fail. That way the gazetted update can't be forgotten. (Production deploys on every push to `main`, so failing it now would stop every deploy until the gazetted PDF arrives.)
- **`grade_rule`** in each file says how a code fits an item's grades inside the phase: `every` (Foundation, Senior: taught in each of the item's grades in that phase) or `one` (the Grades 4–6 draft codes, which name one grade: the item needs that grade). Codes are checked in the phase of each grade, so an item spanning two phases may mix codes.
- Each entry has: the code, its content area, a short summary in our own words, and the grades it applies to (CAPS's N/A cells are left out).

## 3. Where it's used

| Content | Field | Check |
|---|---|---|
| Lessons and projects | `caps: [codes]` (alongside `syllabus_links`, which stays for other subjects' links, e.g. Maths) | Every code exists in the phase for the lesson's grades |
| Junior missions and stories | `caps` (exists) | Same check; replaces the hard-coded pattern |
| Machines topics | `caps` (new, optional) | Same check |

- **Not applicable to the grade:** the build fails, e.g. R.3 on a Grade R lesson, D.10 in Grades R–3.
- **When CAPS changes:** the reference is updated (new `version` and `updated` date). The build lists every item whose codes no longer exist or no longer apply, so editors can fix them: the schemas check only a code's form, and one CAPS report (`apps/web/src/caps/report.ts`) reads every lesson's, topic's and recipe's codes with its grades, under the reference versions; Junior missions and stories list theirs in the same build error.

## 4. AI-suggested links (back office)

1. An editor creates or edits a lesson, project, topic, mission or story in the back office.
2. **Suggest CAPS codes** sends the item's words (title, outcomes, body; no personal data) and the reference codes for its grades to the AI.
3. The AI may only pick codes from that list. Each suggestion comes with a one-line reason: "covers R.5: learners build a robot model from a design".
4. The editor ticks or unticks each suggestion. The chosen codes are saved with `caps_suggested_by: ai` and go through the normal review: `reviewed_by` is required to publish.
5. Batch mode, for existing content: suggest codes for every lesson without `caps`. The suggestions come as one pull request for review.

**Rules**
- AI calls run in the back office only, through the server; keys are never in a page (CLAUDE.md §10).
- The AI never invents a code. Anything outside the list is dropped before the editor sees it.
- A cost cap per day, as for other back-office AI.

## 5. Requirements

| ID | Requirement |
|---|---|
| CR-1 | `content/caps/*.json` with a schema check: unique codes per phase, grades within the phase, summaries ≤ 30 words, `source`, `version` and `updated` set. |
| CR-2 | A shared checker (`packages/settings` or a new `packages/caps`) used by the public build, Junior and the back office. |
| CR-3 | A `caps` field on lessons, projects, Machines topics, missions and stories, validated against the reference for the item's grades. |
| CR-4 | A generated reference page for teachers (`/caps/`), grouped by phase, grade and area; the Lessons list can be filtered by CAPS code. |
| CR-5 | Back office: a code picker filtered by grade, plus **Suggest CAPS codes** (AI, constrained to the list, with reasons), and a batch suggestion run as one PR. |
| CR-6 | On a reference update, a build report lists the items whose codes are missing or no longer apply. |

## 6. Threat notes

| Threat | Mitigation |
|---|---|
| The AI tags content wrongly | Suggestions only from the list, each with a reason; a person confirms; `reviewed_by` before publishing |
| Personal data sent to the AI | Only content words are sent (lessons have no learner data); the existing back-office AI path strips identifiers |
| CAPS wording copied at length | Short summaries in our own words; the reference cites the official document |

## 7. Work plan

Spec approved by the owner (2026-11-28).

1. **CR-1, CR-2** *(built 2026-12-10)*: the reference format, `foundation.json` from `docs/caps-foundation-codes.md`, `senior.json` from `docs/caps-senior-codes.md` (gazetted), and `intermediate.json` from `docs/caps-intermediate-senior-codes.md` (draft status, go-live check); the shared checker; Junior switches to it.
2. **Gazetted update** *(before go-live)*: Grades 7–9 done (2026-11-29). The owner uploads the gazetted Grades 4–6 PDF; the planning chat updates the list; Claude Code updates the data and fixes the lessons the build reports.
3. **CR-3, CR-6** *(built 2026-12-10)*: the `caps` field on all content kinds, the build checks and the update report.
4. **CR-5** *(built 2026-12-10)*: the back-office picker (Content → Lessons → CAPS codes), AI suggestions and the batch run (tag the existing lessons). The AI call runs in the helper service's five-minute job (`apps/helper/src/caps.ts`), the only holder of AI keys; the back office queues requests in `caps_suggestions` (migration 0160), capped at 200 a day plus the helper's monthly budget.
5. **CR-4** *(built 2026-12-10)*: the teachers' reference page `/caps/` (each phase, then each grade folded open, codes by area with the grade's own wording, terms and the lessons that cover the code in that grade; linked from Lessons and the footer) and a **CAPS code** filter on the Lessons list (`?caps=R.5`, read with the grade filter). ⏸ Owner review.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-28 | First draft: one CAPS reference for Grades R–9 as data, checked everywhere; AI suggests links from the list, a person confirms |
| 0.2 | 2026-11-28 | Approved; Grades 4–9 from the 2021 drafts with strand.grade.term codes; production build blocked until the gazetted versions replace the drafts |
| 0.3 | 2026-11-29 | Senior Phase gazetted (2024): same C/R/D codes as the Foundation Phase, per-grade summaries and terms; `senior.json` from `docs/caps-senior-codes.md`; only Grades 4–6 remain draft |
| 0.4 | 2026-12-10 | CR-1, CR-2 built: `content/caps/*.json`, the shared checker in `packages/settings/src/caps.ts`; go-live check as a warning plus `CAPS_GO_LIVE=true` and `npm run go-live-check`; `grade_rule` per phase |
| 0.6 | 2026-12-10 | CR-5 built: picker, suggestions answered by the helper service's job (the only holder of AI keys), batch as one pull request, `caps_suggested_by: ai`; lessons only for now |
| 0.5 | 2026-12-10 | CR-3, CR-6 built: one CAPS report in the build for lessons, topics and recipes (missions and stories alongside); "projects" means the lesson projects |
| 0.7 | 2026-12-10 | CR-4 built: `/caps/` and the CAPS code filter on Lessons, for owner review |
