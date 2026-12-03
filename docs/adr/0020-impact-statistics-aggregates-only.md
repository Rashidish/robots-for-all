# ADR-0020: Impact statistics are aggregates only

- **Status:** Accepted (part of the impact reporting spec, approved by the owner on 2026-11-29)
- **Date:** 2026-12-02
- **Decider:** Rashid Ishmail

## Context
Impact reporting (spec `docs/specs/impact-reporting.md`) gives funders, the education department, schools and teachers numbers about who the platform reaches and what they learn. The people behind those numbers are mostly children. CLAUDE.md rules that apply:
- collect the minimum (§7);
- no trackers or analytics SDKs (§10);
- zero-rating (§2.2);
- POPIA.

Two new kinds of raw data come in with IR-2:
- print events;
- "I taught this" counts.

The existing M5 records (sheets, badges, observations) and the IR-1 profile answers (gender, age band, places) also feed reports.

## Options considered
| Option | Privacy | Cost | Notes |
|---|---|---|---|
| A. **Nightly aggregates, reports read counts only** (Postgres functions; no new service) | Reports never see a person; raw print events deleted on each run | Nothing new: the certificate service's daily job calls one function | Small-group suppression in one place, so every report, download and the public page share it |
| B. Reports query the raw tables with row-level security | A reports role able to join records to learners | Nothing new | One mistake in a report query exposes children; suppression repeated in every report |
| C. A third-party analytics product | Sends usage to another company; breaks §10 and zero-rating | Free tiers exist | Counts visits, not learning |

## Decision
**A.**
- **Print counter:** the browser always calls `count_prints` signed out, through `/db/` on our own domain. It stores the item, kind, language, grades and day, with only "learner" or "adult" as who. There is no account id, cookie, IP address or time of day.
- **Nightly job:** `build_stats()` runs from the certificate service's daily job.
  - It writes `stats_daily` with counts by measure, day and split keys (item, kind, language, grade, province, quintile, area, gender, age band, user type), and never an account id.
  - Raw print events are rolled in and deleted on every run, so they are kept for at most 2 days.
  - Daily record measures are rebuilt for the last 3 days and then frozen.
  - People are counted once per month; enrolment and organisations are daily snapshots.
- **Reports:** they read only through `stats_cells()`, for a new back-office role `reports` (and owners). It applies a **minimum group size of 10** when the report is built:
  - any cell under 10 is hidden;
  - when only one cell would be hidden, the next smallest is hidden too, so it can't be worked out from the total;
  - each run goes into the audit log.

## Consequences
- Counts carry the school or club they belong to (IR-4 scopes, migration 0040), never a family group or personal learner; a scope of fewer than 3 schools or clubs can't be split by gender or age band.
- Reports can't answer questions about one learner, by design. Teachers still see their own class through M5.
- **Measures that count people** (active learners, adults seen) need one whole month. Snapshots use the last day in the period. The report builder (IR-4) shows a series of months rather than adding months together.
- **Deleted accounts:** the counts of earlier days stay; nothing in them points back to the deleted account.
- **Uneven splits:** splits that no source provides stay empty, e.g. no gender for prints, and no quintile for family or personal learners.
- **Accuracy:** a run late in a month can miss adults seen after it, on the month's last day. This is accepted.
- **Changing the rules:** a new measure, a new split or a change to the minimum group size is a change to this ADR.
