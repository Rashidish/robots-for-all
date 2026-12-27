# Spec: Open designs library

> **Version:** 0.10 · **Date:** 2026-12-27 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-25, planning chat)
> **Class:** private (the finder and the adapt workflow are back office; the library pages follow the public site's rules).
> Depends on: the Outbox (`outbox.md`), lesson format (CLAUDE.md §6), controller profiles (ADR-0030), parts catalogue, template generator, CAPS reference (caps-reference CR-5), the withdrawn list, modules (`modules.md`), outcome packages (`outcome-packages.md`), growth engine claims check (GE-5), the helper service (ADR-0018), CLAUDE.md §7 and §8.

## 1. Why

Makers around the world share good cardboard robot designs under open licences. We bring the best of them to free users, rebuilt to our rules, credited to their makers, and **never sold**.

## 2. Owner decisions (2026-12-25)

1. A library of its own, **free use only, never sold**.
2. **Always off for paying partners**; behind an on/off switch for free users.
3. Every project is **adapted to our rules**: our safety rules and our listed controllers (micro:bit V2, Pico, ESP32), and linked to **CAPS**.
4. Each project is a **full lesson** (PRIMM, CAPS codes, answer sheet, templates).
5. A **finder agent** looks for new designs **every 30 days**; a **register** keeps everything transparent.
6. The finder checks only **licence, duplicates and off-topic**. Fit for cardboard, controllers, safety and cost is judged in the **adapt phase**, which can reject.

## 3. Requirements

### 3.1 The library

| ID | Requirement |
|---|---|
| OD-1 | **Its own folder**, `content/open-designs/<id>/`, apart from our own lessons. Each item is a full lesson in our lesson format (CLAUDE.md §6), with its templates, starter program and world. |
| OD-2 | **A source block** in front matter: `source: { title, maker, url, licence, licence_evidence, checked_on, permission (null or a reference), changes }`. The lesson's licence is **the original's**, never replaced by ours; the page shows "Based on *title* by *maker* (licence). Adapted by Robots For All: *changes*." with the link. |
| OD-3 | **Licences allowed:** CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA, or the maker's written permission to adapt and share. **Never:** NoDerivatives, GPL or other software licences for content, "all rights reserved" or no licence without permission, anything the maker sells. The build fails on a missing or disallowed licence. |
| OD-4 | **Switches:** the legal switch `open_designs` (off until the lawyer signs off, lawyer review §3.19) and the platform module `open_designs` for free users (off by default). The server checks both. |
| OD-5 | **Never for paying partners:** the server refuses the library to anyone acting inside an organisation on a paid tier or add-on, whatever the switches say. A person's own free account may see it (owner, 2026-12-25). The module can't be added to any tier, add-on or outcome package (test). |
| OD-6 | **Never sold or used to sell:** no kit, store item or "where to buy" bundle for a library lesson; it is never named in proposals, outcome packages or marketing (growth engine claims check, GE-5, blocks it). Parts lists still name catalogue parts with dated price ranges. |
| OD-7 | **Takedown:** any item can be withdrawn at once from the withdrawn list; a maker's request is acted on within 7 days and recorded in the register. |

### 3.2 Adapting to our rules

| ID | Requirement |
|---|---|
| OD-8 | **Our controllers only:** rebuilt on a board in `content/controllers`; programs use robot calls (ADR-0008), run in the simulator where the design moves, and have a starter program. Other boards (Arduino, Crazy Circuits) are replaced. |
| OD-9 | **Our safety rules:** battery only, low voltage, no coin or button cells, no mains, no 9 V batteries; servos and motors from the parts catalogue (large servos replaced, for example MG996R by SG90, or the design is rejected); servos powered through a listed driver board; adult help marked for knives and hot glue. Electrical designs pass the back office's voltage and current check. |
| OD-10 | **Cardboard and our templates:** redrawn as true-scale A4 hand-cut sheets from the template generator (pictures without words), with a laser file where the design suits one; parts named from the catalogue with stand-ins. |
| OD-11 | **CAPS:** each lesson carries `caps` codes from `content/caps` with its grades, chosen in the back office picker (AI suggestions allowed, `caps_suggested_by: ai`, a person confirms). |
| OD-12 | **Reviewed and build-tested:** `reviewed_by` and `build_tested_by` required to publish, as for our lessons; our brand rules apply ("brick-system compatible", micro:bit as a word). |
| OD-13 | **Can't adapt:** the adapt phase may reject a candidate with a reason (material, controller, safety, too complex, cost, licence doubt); the reason goes in the register. |
| OD-14 | **AI drafting** of an adaptation only after a person accepts the candidate, through the helper service with caps, behind the switch `open_designs_ai` (off); the draft is `status: in_review` until reviewed (CLAUDE.md §8). |

### 3.3 The finder (every 30 days)

| ID | Requirement |
|---|---|
| OD-15 | **Runs every 30 days** in the back office, behind the switch `open_designs_finder` (off), with a cost cap per run. |
| OD-16 | **Sources:** Printables, Thingiverse, Hackaday.io, Instructables, GitHub and OER Commons, by cardboard robotics keywords; through official APIs or feeds where the site's terms allow, never scraping where they forbid it. The sources and their terms are listed in the back office. |
| OD-17 | **Checks only:** the licence (OD-3, with the licence text or page saved as evidence), duplicates (already in the library, the queue or the register), and off-topic (not a robot, mechanism or maker project). It never rejects for material, controller, safety or cost. |
| OD-18 | **Candidate cards**, at most 20 a run, **ranked** by how close each is to cardboard, our controllers and low cost; reviewers start at the top. **About 5 adaptations a month** to start (owner can change it). |
| OD-19 | **Maker notes through the Outbox** (`outbox.md`): for a CC-licensed design, a courtesy note drafted automatically **after its lesson is published**, saying what we made, with links to the lesson and its register entry, the credit and licence, our promise that it is free and never sold, and how to ask for changes or a takedown (no ask for money, no tracking). For a permission-only design, a permission request **before** any adapting. A person reviews and sends each one; replies are filed in the register. |
| OD-20 | **Recheck:** each run checks every library item's source is still up and its licence unchanged, and flags changes for a person. |

*As built (OD-b1, 2026-12-26, migration 0509, private):* back office *Open designs: finder* (`/open-designs/finder/`, content editors and owners). Sources are feeds (RSS or Atom) added by a person with the site's terms page and what the terms allow (required); robots rules are kept, our own name is sent and nothing behind a login is read. *Run the finder* works only while the legal switch `open_designs_finder` (off; lawyer review §3.19) is on, once every 30 days (an owner may run it sooner); the owner sets the cost cap (sources and design pages read a run). The licence check reads the design page: it must link exactly one Creative Commons licence we may adapt, and the link is saved as evidence; NoDerivatives, CC0, no licence, "all rights reserved" or two licences are not saved. Duplicates are checked against the library's source links, the register (any status) and the run itself, with links compared without `www.`, query or trailing slash. Off-topic: no robot, mechanism or maker word (and none of the source's own keywords, if it has any). Candidates are ranked 0 to 100 (cardboard, our boards, low cost) and at most 20 are saved a run, shown first by rank on *Open designs*. No AI calls. The run on its own came with OD-b3 (below).

*As built (OD-b2, 2026-12-26, migration 0520, private):* **Recheck (OD-20):** each finder run reads every library design's original again (from its source block in the repository; robots rules kept, outside the page cap) and records it: up with the same licence, gone, a different licence, no licence we may adapt now, or robots rules now asking us not to read it (a permission-only design is checked for being up only). Anything but the first is flagged on *Open designs: finder* until a person marks it seen (audited); withdrawing the lesson stays a person's decision. **Maker notes (OD-19):** when the register sees a CC design's lesson published (from the repository) and the maker's public contact holds an email, it drafts the courtesy note into the Outbox (kind *Designer note*), once per find (again only if discarded); the words are fixed in the database: what we made, the lesson and register links, the credit and licence, free and never sold, how to ask for changes or a takedown, no ask for money, no tracking. A permission-only design gets no courtesy note. *Ask a maker for permission* on *Open designs* drafts the permission request (kind *Permission request*) for a design whose licence we can't use, before any adapting, once per link and never for a link already in the register. A person reads, edits and sends each one in the Outbox; replies are filed there, and the register shows each note's status and replies with a link to it.

*As built (OD-b3, 2026-12-27, migration 0529, private; owner chose option 1 for scheduled back-office jobs, funders register §12a):* the finder also runs on its own. Every day at 02:30 SAST the admin Worker's cron asks the database (`od_run_start`); a run starts only while `open_designs_finder` is on, no run is going and the last run (a button run included) started 30 days ago or more, so it comes every 30 days and never sooner. It does the same work as *Run the finder* (the sources switched on, the owner's caps, the library's designs from the repository for duplicates and the recheck) as the database role `od_finder`: no login, a long-lived token the owner makes (`docs/deploy.md` §5 step 12) set on the Worker as `OPEN_DESIGNS_RUN_KEY`, allowed to run only six wrappers (`od_run_start`, `od_run_source_read`, `od_run_known`, `od_run_save`, `od_run_recheck_save`, `od_run_finish`). What it saves has no person (`started_by`, `found_by` and the audit rows' user empty); audit rows `opendesigns.finder_run` (start and finish) say actor `open-designs-finder-run`; the heartbeat `open_designs_finder` shows on *Capacity*, with a warning after 31 days while the switch is on. A person's run and the role's run can't use each other's. Without the key the cron does nothing. No AI call, nothing sent.

### 3.4 The register

| ID | Requirement |
|---|---|
| OD-21 | **Back office:** every find with source, maker, licence and evidence, date checked, status (candidate, accepted, can't adapt, adapted, published, withdrawn), reason, what we changed, maker contact and replies. Audited. |
| OD-22 | **Public page** `/open-designs/register/` (always on, even where the library is off): published and withdrawn designs with maker, original link, licence, date checked, what we changed and, for withdrawn ones, why. No candidates or rejected finds. |

## 4. Threat notes

- **Licence mistakes:** evidence saved per item, a build-time licence check, maker notes, takedown within 7 days.
- **Commercial use of non-commercial work:** server-side refusal for paying partners, no packages or store links, claims check in marketing.
- **Unsafe originals:** nothing published as found; adapted, safety-checked, reviewed and build-tested first.
- **Site terms:** official APIs or feeds only; terms recorded per source.
- **Cost:** caps on finder runs and AI drafts.

## 5. Acceptance criteria

1. A lesson without a source block or with a disallowed licence fails the build (test).
2. The library is refused to a member of an organisation on a paid tier, with both switches on (test).
3. The `open_designs` module can't be added to any tier, add-on or package (test).
4. A finder run saves no candidate with a disallowed licence and no duplicate (test).
5. A withdrawn item disappears from the library and shows as withdrawn on the public register (test).
6. No AI call is made while `open_designs_ai` or `open_designs_finder` is off (test).

## 6. First items

The STEAMLabs laser-cut cardboard robot kit and the LOFI Robot face modules (both CC BY-NC-SA); their courtesy notes go through the Outbox once each lesson is published (owner, 2026-12-25). Then the CC BY connectors once their licence is confirmed. The verified source list is the Sheet *Cardboard design sources, verified* (2026-12-25).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.10 | 2026-12-27 | OD-b3 built: the finder's run on its own every 30 days as the `od_finder` role (migration 0529) |
| 0.9 | 2026-12-26 | OD-b2 built: the recheck of library designs in each finder run, flagged for a person; courtesy notes and permission requests drafted into the Outbox (migration 0520) |
| 0.8 | 2026-12-26 | OD-b1 built: the finder's sources with their terms, the caps, *Run the finder* behind `open_designs_finder` once every 30 days, the licence, duplicate and off-topic checks, at most 20 ranked candidates (migration 0509) |
| 0.7 | 2026-12-25 | OD-a3b built: review kind `open_design` (migration 0495): the lesson checklist plus licence checked, credit right and our rules kept; build test as for lessons; Open designs: review in the back office; the CAPS picker opens open designs too (OD-11) |
| 0.6 | 2026-12-25 | OD-a3c built: AI drafting of an accepted find behind `open_designs_ai`, with a monthly cap (migration 0488) |
| 0.5 | 2026-12-25 | OD-a3a built: the register and adapt workflow in the back office (migration 0487); the rest of OD-a split into OD-a3b (review) and OD-a3c (AI drafting) |
| 0.4 | 2026-12-25 | OD-a2 built: the library pages behind the `open_designs` site switch, the credit line, the phone's check with the database (migration 0486) |
| 0.3 | 2026-12-25 | OD-a1 built: the format and licence check, the switches and module (migration 0485), the paying-partner refusal, `open_design` on the withdrawn list, the public register |
| 0.2 | 2026-12-25 | Maker notes after publishing, drafted into the Outbox and sent by a person (owner) |
| 0.1 | 2026-12-25 | First draft from the planning chat (owner, 2026-12-25: free use only, never sold, off for paying partners, adapted to our rules and CAPS, full lessons, monthly finder and register) |
