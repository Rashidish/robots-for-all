# Spec: Assessment framework (DBE / CAPS aligned)

> **Version:** 0.45 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved (decisions of 2026-11-23 and 2026-11-30); the weighting stays *pending* until the pilot district confirms it (§2.4)
> Depends on: M5 Teach (accounts, organisations, classes, sign-in, the certificate service and name key; `docs/specs/M5-teach.md`), M6 AI helper (ADR-0018), the submission kit (`docs/specs/submissions.md`), answer sheets (`docs/specs/answer-sheets.md`), Junior observations (`docs/specs/junior.md`), CAPS codes (`docs/caps-foundation-codes.md`, `docs/caps-senior-codes.md`, `docs/caps-intermediate-senior-codes.md`), impact reporting (`docs/specs/impact-reporting.md`), CLAUDE.md §2, §7 and §8.
> Companion: `docs/school-compliance-statement.md` (shown to principals at enrolment).
> v0.7 brings the spec into the repo and fits it to what was built after 23 Nov. **Owner decisions (2026-11-30):** identity and names **reuse M5** (one sign-in, one vaulted name key in the certificate service; a printed Learner ID and Staff IDs are added; the separate school key is dropped); **full names appear on the formal record sheet and the SA-SAMS capture sheet, printed only**; video comes later (submissions S6); the kit and formal assessment are **queued together**. Gender: now collected for impact reporting, never used in assessment (§8).

---

## 1. Purpose

Schools that use Robots For All must be able to run their whole **Coding and Robotics programme of assessment** on the platform, in line with DBE policy: planning, allocating tasks, marking, record keeping, moderation and reporting. The records must stand up to a Departmental Head (DH), the School Management Team (SMT), a district subject adviser or a provincial moderator.

Clubs, coaches, parents and homeschool families use the same tools in a lighter **informal** mode, where AI is the moderator and a person decides appeals.

**Online or paper:** both, always. Learners write tests and exams on paper or hand in practical work through the submission kit (code, photos, notes); a one-phone classroom uses Collect mode. Teachers keep marks in an offline markbook; the record sheet, teacher file and SA-SAMS capture sheet are printable PDFs.

---

## 2. Policy sources and how they rank

### 2.1 Sources
| Document | Status | How we use it |
|---|---|---|
| **National Protocol for Assessment Grades R–12** (Gazette 34600, 12 Sep 2011; amended Gazette 36042, 28 Dec 2012) | **Current national policy** | Main source for §3 and §5 |
| **CAPS Coding and Robotics, Foundation Phase** (gazetted) | Current | Grade R–3 pack: observation-based; Junior's "seen / not yet" observations are the Grade R–2 record |
| **CAPS Coding and Robotics, Intermediate Phase, Final Oct 2025**, Section 4 (Table 4-9, Annexure B rubrics) | Final text; gazetted copy still to be uploaded by the owner | Grade 4–6 pack |
| **CAPS Coding and Robotics, Senior Phase** (2024 edition and 2025 revision; codes and Table 4-12 in `docs/caps-senior-codes.md`) | Current / revision | Grade 7–9 pack: 2025 revision (60 : 40, 8 tasks) as default, 2024 edition (CASS 40 : exam 60 with mini practical tasks) as a stored alternative; both pending |
| 0.10 | 2026-12-05 | ASM-1 built: Learner IDs and Staff IDs (migration 0074) with a Luhn mod 32 check character (it catches every one-character typo and swaps of neighbours except 0 and Z); typed IDs read I and L as 1 and O as 0; IDs never change. Learner IDs list under each class with QR codes (the QR holds the ID only), Staff ID on the account page; Principal and DH roles for schools, with a teacher's rights until ASM-3 to ASM-6 add theirs |
| 0.11 | 2026-12-05 | ASM-2 split into 2a (format, packs, rubrics) and 2b (back-office review). ASM-2a built: a pack has schemes (one default), each with its source and status, the four terms' task slots and the year mark as parts with relative weights (a slot's share is worked out, so 60 : 40 or 40 : 60 with mini practical tasks are both data); the 7-level scale from the National Protocol. Table 4-12 and 4-9 don't set each task's share of the SBA mark: equal shares, pending. The Intermediate term layout follows the Senior 2025 revision until it is checked against the printed Table 4-9 (test plan B132) |
| 0.12 | 2026-12-05 | ASM-2b built: Content → Assessment in the back office lists the packs and rubrics; each pack shows its schemes with every task's share of the year mark worked out from the file, each rubric its criteria and levels in English. Reviewers approve with a pack checklist (sources, pending marked, layout, weights, scale, rubrics, no gender, read by a person) or a rubric checklist (matches Annexure B, plain words, distinct levels, grades, every language); no build test (migration 0075). The back office changes only a file's own top-level status lines and never merges a change to a rule's confirmed/pending status by itself. Packs join the withdrawn list once the site uses them |
| 0.13 | 2026-12-05 | ASM-3a built (§5.11): the statement page `/school-statement/` and the principal's Formal assessment panel on the account page, behind the `formal_assessment` switch (off until the lawyer signs off); opt-in A and admission numbers, the opt-in record and withdrawal (migration 0078). B, C and the district link wait for ASM-3b |
| 0.14 | 2026-12-05 | ASM-4a built (§5.2): programme planner, SMT approval and returns, changes after approval, the school assessment plan on `/plan/` and in parents' inboxes (migration 0079). Tasks wait for ASM-4b |
| 0.15 | 2026-12-05 | ASM-3b built (§5.11 step 4): the district's agreement by emailed link, the district page, B and C, withdrawal by the district or principal, the plan's parent notice (migration 0080) |
| 0.16 | 2026-12-05 | ASM-4b1 built (§5.3): tasks for approved slots, pre-moderation by the principal or a DH, versions (migration 0081) |
| 0.17 | 2026-12-05 | ASM-4b2 built (§5.3): publishing the brief, allocation, opening after the brief, alternate assessment, the learner's School tasks (migration 0082) |
| 0.18 | 2026-12-05 | ASM-4b3 built (§5.3): the school's own rubrics, printable tasks (migration 0083) |
| 0.19 | 2026-12-06 | ASM-5 split into 5a (calculation engine), 5b (marks in the database) and 5c (the offline markbook); ASM-5a built (§5.5): `packages/assess/src/calc.ts` |
| 0.20 | 2026-12-06 | ASM-5b built (§5.4): marks in the database (migration 0087); FR-M5 moves to ASM-6 with the sign-off |
| 0.21 | 2026-12-06 | ASM-5c split into 5c1 (marking one task) and 5c2 (term and year marks); ASM-5c1 built (§5.4): the Markbook under each open task, offline saves, evidence beside the mark (migration 0088) |
| 0.22 | 2026-12-06 | ASM-5c2 built (§5.5): term and year marks per class on the teacher's phone (migration 0089) |
| 0.23 | 2026-12-06 | ASM-6 split into 6a–6e; ASM-6a built (§5.4 FR-M5, §5.8 FR-R2): sign-off of a task's marks and changes after it (migration 0090) |
| 0.24 | 2026-12-06 | ASM-6b split into 6b1–6b3; names and admission numbers on formal records wait behind the `named_records` legal switch (owner rule 2026-12-06); ASM-6b1 built (migration 0091) |
| 0.25 | 2026-12-06 | ASM-6b2 built: the record sheet (migration 0092, `/cert/record-sheet`), behind `named_records` |
| 0.26 | 2026-12-06 | ASM-6b3 built: admission numbers and the SA-SAMS capture sheet (migration 0093, `/cert/admission`, `/cert/sa-sams`), behind `named_records` |
| 0.27 | 2026-12-06 | ASM-6c split into 6c1 and 6c2; ASM-6c1 built: moderation by people at school (migration 0094) |
| 0.28 | 2026-12-06 | ASM-6c2 built: moderators outside the school by expiring link, behind the `moderator_links` legal switch (migration 0095) |
| 0.29 | 2026-12-06 | ASM-6d built: the teacher file, intervention notes and the evidence appendix (migration 0096) |
| 0.30 | 2026-12-06 | ASM-6e split into 6e1 and 6e2; ASM-6e1 built: the irregularity log with the mark held (migration 0097) |
| 0.31 | 2026-12-06 | Owner decision: a parent's deletion request overrides the 5-year retention (FR-X2) |
| 0.32 | 2026-12-09 | ASM-6e2 split into 6e2a and 6e2b; ASM-6e2a built: retention and expiry behind the `formal_retention` legal switch (migration 0134) |
| 0.33 | 2026-12-09 | ASM-6e2b built: the principal's archive download (CSV) |
| 0.34 | 2026-12-14 | ASM-7 split into 7a–7c; ASM-7a built: subject entries per term and the DH's term sign-off (migration 0202) |
| 0.35 | 2026-12-14 | ASM-7b built: learners and parents read signed-off entries on `/report/`; the inbox message carries a link only (migration 0203) |
| 0.36 | 2026-12-14 | ASM-7c built: formal assessment counts into impact reporting (migration 0204) |
| 0.37 | 2026-12-16 | ASM-8 split into 8a–8c; ASM-8a built: AI first moderation of tasks (§6.2) behind the `ai_moderation` legal switch and opt-in B: findings per area, the DH's agree or disagree per finding (migration 0227, prompt `task-1`) |
| 0.38 | 2026-12-16 | ASM-8b split into 8b1 and 8b2; ASM-8b1 built: AI first moderation of marking (§6.3), rule flags, the AI's view per learner under random run IDs, the report and the suggested sample (migration 0228, prompt `mark-1`) |
| 0.39 | 2026-12-16 | ASM-8b2 built: the markbook's AI moderation of marking (ask, report, sample, the teacher's response for the DH; migration 0229) |
| 0.40 | 2026-12-16 | ASM-8c1 built: the calibration gate, agreement fallback and caps per school in the database and helper (migration 0230) |
| 0.41 | 2026-12-16 | ASM-8c2 built: the back-office AI moderation screen, the SMT's agree or not on marking, the advisory note |
| 0.42 | 2026-12-16 | ASM-9a built: scanned scripts in the database and files service behind the `script_scans` switch and opt-in C (migration 0231) |
| 0.43 | 2026-12-16 | ASM-9b built: guided capture of scanned scripts in the markbook |
| 0.44 | 2026-12-16 | ASM-9c built: scanned pages in AI first moderation of marking (migration 0232) |
| 0.45 | 2026-12-24 | Modules MOD-g4p built: the SA-SAMS capture sheet is a sub-switch of formal assessment (`formal_assessment.sa_sams`, site switch `sa_sams`, on; migration 0426); off for the platform, a kind or the school, the markbook hides its button and the database gives no rows for it; the record sheet stays |
| **DBE Circular S33 of 2022** (SBA and exam weightings from 2023, until repealed) | Current | Weighting conflict (§2.4) |
| National Protocol on Assessment for Schools 2005; NCS Assessment Guidelines 2007 | Replaced / pre-CAPS | Background only |
| Provincial circulars | Procedure | Provincial overlay (moderation levels and samples, irregularity committees, SA-SAMS capture) |

### 2.2 Order of precedence (built into the policy pack)
**Current DBE circular → subject CAPS (Section 4) → National Protocol for Assessment → provincial overlay (procedure only, never weightings).**

### 2.3 Intermediate Phase minimum (CAPS Table 4-9)
8 formal SBA tasks a year, 2 per term (tests, a mid-year examination, practical tasks, a project), plus the end-of-year examination. The term layout is stored as pack data and checked against the printed table when the pack is written.

### 2.4 ⚠ Weighting conflict (must be confirmed before formal mode goes live)
| Source | Gr 4–6 SBA : exam | Gr 7–9 |
|---|---|---|
| National Protocol 2011, para 6(2) | 75 : 25 | 40 : 60 |
| Generic CAPS requirement (provincial instructions) | 60 : 40 | 40 : 60 |
| **Circular S33 of 2022** | **80 : 20** | **60 : 40** |
| **Coding and Robotics CAPS, Intermediate Phase, Table 4-9** | **60 : 40** | — |
| **Coding and Robotics CAPS, Senior Phase, 2024 edition, Table 4-12** | — | **CASS 40 : final exam component 60** (exam 40 + mini practical tasks 20); each term practical 70% + test 30% |
| **Coding and Robotics CAPS, Senior Phase, 2025 revision, Table 4-12** | — | **SBA 60 : exam 40**, 8 tasks (as Intermediate Phase) |
| *GET CAPS Amendments, Intermediate Phase, abridged Section 4 (draft 7, seen 2026-12-03)* | *75 : 25 (SBA including the June exam : end-of-year exam) for Languages, Mathematics, Natural Sciences and Technology, Social Sciences* | — |

The draft abridged Section 4 amendments move the other Intermediate Phase subjects to 75 : 25 but **don't cover Coding and Robotics**, and they're a draft; they're a strong hint that the Coding and Robotics figure may change too. The packs are **built** with the subject CAPS figures marked **"pending confirmation"**. The weighting is pack data, so nothing is blocked. It is confirmed with the pilot district at **P1** (§13) and the compliance statement says it is pending.

---

## 3. What the policy requires: compliance matrix

Paragraph numbers refer to the National Protocol for Assessment 2011 (NPA) unless marked otherwise.

| # | Requirement | Source | Platform feature |
|---|---|---|---|
| R1 | Informal assessment need not be recorded; formal tasks **must** be recorded and feed progression or promotion | NPA 4(2), (6), (7) | Informal and formal never mix (§4.1) |
| R2 | Learners know the criteria, what is assessed and the expected length **before** the task; feedback **after** | NPA 4(1), (3) | Learner brief with the **evidence checklist**, published before the task opens; feedback required before release |
| R3 | Forms of assessment suit age and development and cover a variety of skills | NPA 4(5), 17(8) | Variety check in the planner; AI task review if opted in |
| R4 | Programme to the **SMT before the year starts**; school assessment plan to **learners and parents in week 1 of Term 1** | NPA 4(8) | Approval and publish workflow (§5.2) |
| R5 | A mark per task and a consolidated mark; evidence **evaluated, checked and authenticated by the teacher** | NPA 8(1) | Authentication **locks the submission** (§5.4) |
| R6 | The **teacher file** is complete, kept for every subject, may be electronic | NPA 8(2)–(3), 22 | Digital teacher file (§5.6) |
| R7 | Teacher file contents: teaching plan, assessment plan, tasks and memos, resources, record sheet, intervention notes | NPA 22 | The teacher file builds itself |
| R8 | Missed SBA with a valid reason: another opportunity, or left out and re-weighted; evidence of the reason kept | NPA 8(5)–(7) | Non-submission workflow; the kit reopens for that learner |
| R9 | Valid reasons: illness with a certificate; death of an immediate family member; a court appearance; anything else the Head accepts | NPA 8(6) | Fixed reason types; **no certificates stored** (the school keeps them) |
| R10 | Fewer than the minimum tasks: marks adjusted after a DBE investigation | NPA 8(8) | Term sign-off blocked when the programme is short |
| R11 | Exam absence through illness: mark from SBA; absent without a valid reason: may not write the final exam | NPA 12(2)–(3) | Exam-status codes; eligibility review by the SMT |
| R12 | Record against each task; report the term total; promotion on the composite of all four terms | NPA 17(1) | Calculation engine (§5.5) |
| R13 | Gr 4–9: national codes, descriptions and percentages | NPA 17(3)–(4), 19, 20 | Every result shows code, description and % |
| R14 | Recording and reporting in the school's Language of Learning and Teaching (LoLT) | NPA 16(4) | i18n for reports, record sheets and the statement |
| R15 | **Record sheet minimum:** subject, grade and class, **learners' names**, dates, task names, results, support comments | NPA 24(2)–(3) | Record sheet with Learner ID **and full name, printed by the certificate service** (§4.6) |
| R16 | Report cards once a term; strengths and needs; parents have access | NPA 25 | We produce the subject entry; SA-SAMS produces the report card |
| R17 | Schedules 4 times a year; end-of-year schedule kept 5 years | NPA 26 | Out of scope; we feed SA-SAMS |
| R18 | The learner profile is confidential and stays at the school | NPA 27–28 | **Never stored** |
| R19 | Alternate assessment for learners with barriers to learning | NPA 29 | Alternate-assessment settings and alternative evidence types (§5.3) |
| R20 | Moderation from Grade 4 at school, cluster or district, and province levels | NPA 6(4); provincial circulars | People are final moderators at every level; AI first moderation only with district agreement |
| R21 | Coding and Robotics Gr 4–6: 8 formal tasks plus the exam; Annexure B rubrics | CAPS IP Table 4-9 | Policy pack and rubric library |
| R22 | Gr 4–6 keep controlled tests, including mid-year | Circular S33/2022 | Task types in the pack |

### 3.1 National scale (NPA Tables 1–3)
| Code | Description | % |
|---|---|---|
| 7 | Outstanding achievement | 80–100 |
| 6 | Meritorious achievement | 70–79 |
| 5 | Substantial achievement | 60–69 |
| 4 | Adequate achievement | 50–59 |
| 3 | Moderate achievement | 40–49 |
| 2 | Elementary achievement | 30–39 |
| 1 | Not achieved | 0–29 |

---

## 4. Design decisions

### 4.1 Formal and informal never mix
Badges, answer sheets, Junior observations, challenge scores, competition places and live-session activity are informal and never become a formal mark automatically. A teacher may base a formal task on a lesson activity only by creating a formal task with its own memo or rubric and learner brief.

### 4.2 SA-SAMS stays the official record
We cover the teacher's legal responsibilities (programme, tasks, record sheet, teacher file, moderation evidence, subject marks) and feed SA-SAMS, which produces report cards and schedules.

### 4.3 Rules are data, not code
A versioned **policy pack** per phase, grade and year (`content/assessment-packs/`) holds every rule with its source and status (confirmed / pending), checked at build like other content and changed through the back-office review flow.

### 4.4 Paper first, offline first
Every formal task prints, every rubric works on paper, the markbook works offline on one phone, and evidence can always be handed in on paper as well as through the submission kit.

### 4.5 Who moderates (owner decisions, 2026-11-23)

| | Informal mode | Formal mode |
|---|---|---|
| **Marks or scores** | AI, or the learner, teacher or coach | **The teacher** (NPA 8(1)(e)) |
| **First moderator** | **AI** | **AI if the school opted in with district agreement**; otherwise the DH |
| **Final moderator** | **AI**; a person decides appeals, safety flags and **top competition places** | **A person at every level**: DH, subject adviser, provincial moderator |
| **Who can change a mark** | AI within its rules; appeals go to a person | **Only people.** AI recommends, never sets, changes or approves a formal mark |
| **Sign-off** | Automatic, except confirmation of top places | A person, recorded against their **Staff ID** (§4.6) |

**Hard rules**
- **H-1** In formal mode AI output is advisory; a formal mark changes only when a person accepts the change and records a reason.
- **H-2** The human final moderator sees the AI's findings **and** the raw evidence, and can always moderate without AI.
- **H-3** Every AI finding is logged with the model, prompt version, policy pack version and time.
- **H-4** AI never sees names, nicknames, Learner IDs or other identifiers; evidence goes under a random ID per run.
- **H-5** If AI is unavailable, offline or over its cap, moderation carries on with people only.
- **H-6** Exports label items "AI first moderation – human moderated" (formal) or "AI moderated" (informal).
- **H-7** Formal AI moderation runs only for a school with a valid opt-in record (principal + district); the server checks.
- **H-8** Paper-script scans are accepted only from a school that opted in to scans; the server checks.

### 4.6 Identity and names: reuse M5 *(owner decision, 2026-11-30)*

**One sign-in, one name key.** Assessment uses the accounts M5 built: learners sign in with class code → nickname → picture PIN (or a QR sign-in card); staff sign in with a one-time code; the learner's **certificate name** (first name and surname, entered or confirmed by the parent) is encrypted with the **one vaulted name key** held only by the certificate service (`apps/cert`). The separate school key, school recovery sheet and learner sign-in cards of v0.6 are **dropped**.

**Learner ID (added to every learner profile)**
- **Format:** `RFA-7K3M-9Q2X-H`: 8 random Crockford Base32 characters plus a check character (no I, L, O, U). Random, not sequential; encodes nothing about the child.
- **One per learner, for life**, across schools, clubs and home learning; existing profiles get one by migration.
- **It identifies, it never signs in.** It is printed on answer sheets and scripts (box or QR sticker), on the record sheet and SA-SAMS capture sheet next to the name, and on moderation packs (ID only). Collect mode can scan its QR (submissions §4.2).
- **Moving schools:** informal progress and badges move with the profile once the parent approves (M5 linking); **formal records stay with the old school**.
- **Check character** on every ID typed in.

**Staff ID** (`RFS-…`, same format) on every staff account. Every mark, authentication, moderation decision and sign-off is recorded against one. **Signing** a moderation report or term sign-off needs a sign-in within the last 12 hours and the person typing their name; no separate PIN.

**Where names appear (extends M5 FR-22, owner decision 2026-11-30)**
- Unchanged: certificates, badges where the design needs it, and the teacher's console (first name + surname initial, Show names).
- **New: the formal record sheet and the SA-SAMS capture sheet** show the **full certificate name**, **printed only**: the certificate service decrypts the names in memory and draws the PDF for the class's own teachers, the school's DH and principal. Never kept in the browser (no-store, no local storage), never in the back office, logs, moderation packs, district or provincial views, or anything sent to AI. Every print is logged (who, which class, when, how many; never the names).
- **Admission numbers** (optional, the principal's choice): encrypted with the same name key, entered by school staff, printed only on the SA-SAMS capture sheet.
- **Informal mode** shows nicknames only.

**Never stored:** SA ID numbers, LURITS numbers, passport or birth-certificate numbers, dates of birth, medical certificates, diagnoses, learner-profile data.

### 4.7 One way to hand in work
Assignments and lessons use the **submission kit** (`docs/specs/submissions.md`): code from the editor, photos of the completed project, notes and answer-sheet codes. Formal tasks add stricter rules: camera-only by default, evidence locked at authentication, late flags and second-opportunity reopening. Formal evidence is shared publicly only after marks are released and the teacher allows it.

---

## 5. Functional requirements (front office, teacher area)

### 5.1 Roles
Organisation roles added to M5 (row-level security, audit log):

| Role | Rights |
|---|---|
| Learner | Sees the school assessment plan, task briefs, released marks and feedback; hands in work through the kit; can appeal an informal AI result |
| Parent / guardian | Sees the assessment plan and their child's released results; appeals informal results; approves profile links and public sharing |
| Teacher | Programme, tasks (with evidence requirements), allocation, Collect mode, marking, authentication, record sheet, teacher file, subject marks; prints Learner IDs; responds to AI flags; scans scripts if opted in |
| **DH / subject head** *(new role)* | School-level final moderator: pre- and post-moderation sign-off, term sign-off |
| **Principal** *(new role)* | Enrols the school for formal mode and records the opt-ins (§5.11); decides on admission numbers; approves programmes; signs off terms; decides on non-submission, eligibility and irregularities with the SMT |
| District official, provincial moderator | Scoped, expiring links (§5.7): district agreement (§5.11) and moderation at their level, **Learner IDs only** |
| Coach / club leader, homeschool parent | Informal mode, or the planner without the DBE workflow |
| Back-office reviewer | Informal appeals, safety flags, competition confirmations, contributor shares, AI quality sampling |

### 5.2 Programme of assessment (R3, R4, R10, R21)
- **FR-P1** The pack fills in each grade's programme (slots, task types, weightings, each with its source and status).
- **FR-P2** The teacher fills the slots, with variety and minimum-task checks.
- **FR-P3** Submitted to the SMT before the year; approved programmes combine into the school assessment plan.
- **FR-P4** Published to learners and parents by **week 1 of Term 1**, with a reminder to the SMT; parents also get a buttons-only notice through parent engagement's channels.
- **FR-P5** Changes after approval need SMT acknowledgement.

**As built (ASM-4a, 2026-12-05):** on a formal school's card (account page), *Programme of assessment* lets any staff member pick a year (this or next) and a grade; the pack's default scheme gives the slots (type, share of the year mark, a note when its rule is pending), and the teacher gives each a title and a week of the term (all slots, FR-P2). The slots are copied into the programme with their types and shares, so the plan reads the same if the pack changes. Submit sends it to the SMT; the principal or a DH who didn't save it last approves it, or returns it with a note. Saving an approved programme marks the change as waiting; the plan keeps the approved version until the SMT acknowledges it or turns it down (FR-P5). The SMT publishes all approved programmes of the year at once, with a reminder for week 1 of Term 1; learners (from their page) and parents (a `plan` message in their inbox, sent on through their channels) read it on `/plan/` (FR-P4). Every step is in the audit log (migration 0079). The SMT reminder before the year starts, and the plan's notice of AI first moderation and scans, come with the district work (ASM-3b).

### 5.3 Tasks and allocation (R2, R19, R21, R22)
- **FR-T1** A task has: type, grade, term, CAPS content area and codes, topic, marks, duration, **learner brief**, memo and/or rubric, a printable version, resources, LoLT.
- **FR-T2** Rubric builder seeded with CAPS Annexure B, a Foundation Phase observation checklist (from Junior's observations) and a robotics project rubric.
- **FR-T3** Pre-moderation: AI task review first if opted in, then **DH approval**; approved tasks are locked and versioned.
- **FR-T4** A task cannot open before its learner brief is published.
- **FR-T5** Allocate to a class, a common task across classes, groups or pairs (individual part by default), or individuals.
- **FR-T6** Alternate assessment per learner (grade-level, modified or alternate attainment); only the type is stored. Alternative evidence can be set per learner (e.g. photos instead of written notes).
- **FR-T7** **Evidence requirements** per task (submissions §3), shown in the learner brief as the evidence checklist.

*As built (ASM-4b1, migration 0081):* a task fills one slot of an approved programme (`save_task`), with marks or a library rubric (or both), the memo seen only by the school's staff, and evidence in the lesson `evidence` shape. The teacher submits it; the principal or a DH who didn't save it approves it (locked, a copy kept in `assessment_task_versions`) or returns it with a note of 3–300 characters. Saving an approved task starts the next version as a draft, approved again before it counts. Allocation, opening, the learner's brief, printing and alternate assessment come with ASM-4b2; AI task review with ASM-8.

*As built (ASM-4b2, migration 0082):* staff publish the brief of a task with an approved version (`publish_task_brief`). A class's teacher allocates it (`allocate_task`): every learner, some learners, pairs (2, or 3 for an odd one out) or groups of 2 to 6, each learner once; the same task in several classes is a common task. It opens for learners once the brief is published and the opening day has come; once open, only the due date changes and it can't be taken back. Learners (`my_formal_tasks`) see the last approved version (a change waiting for approval never reaches them), never the memo, with their partners' nicknames and their own evidence. Per learner the teacher sets the attainment (grade level, modified or alternate: the type only; the audit log records that something changed, not the type) and other evidence (photos instead of written notes). Printing and the rubric builder come with ASM-4b3.

*As built (ASM-4b3, migration 0083):* the school's own rubrics and checklists (`save_school_rubric`, `school_rubrics`, `delete_school_rubric`): 2 to 8 criteria, 4 levels each for a rubric, none for a checklist, started from a library rubric in the page's language or from nothing. A task uses a library rubric or one of the school's own, never both. A school rubric used by a submitted or approved task is locked (copy it to change it), so what learners were assessed on never changes. Each task prints from the account page on A4: the learners' copy (brief, what to hand in, resources, the rubric, a Learner ID line, never the memo) and the staff copy (the same with the memo, marked as a staff copy).

### 5.4 Marking, authentication and non-submission (R5, R8, R9, R11)
- **FR-M1** Offline markbook per question or rubric criterion: total, %, code, weighting; each entry records the Staff ID and time; the learner's submission shown **side by side** (code with "runs ✔" and history, photos, notes, answer-sheet record).
- **FR-M2** Teacher authentication of each learner's evidence **locks the submission** and stores its hash. Unauthenticated evidence doesn't count.
- **FR-M3** Non-submission: valid reason (type) → second opportunity (the kit reopens for that learner with a new due date) or left out and re-weighted; no valid reason → as the pack defines, with an exam eligibility flag; exam illness → mark from SBA.
- **FR-M4** Feedback is required before release.
- **FR-M5** A change after sign-off needs a reason and DH approval; both values are kept.
- **FR-M6** Script scanning (opt-in C only): guided capture, about 150 KB a page, queued offline; stored in the `/files/` store, linked by Learner ID; the name area covered on the device before upload.

  *Built (ASM-9a, migration 0231):* behind the `script_scans` legal switch (off until the lawyer signs off) and opt-in C, both checked by the server (H-8). The class's teacher stores a learner's script a page at a time (pages 1 to 20, a photo without metadata, at most 200 KB) through `/files/scan`; the phone must say the name area was covered, or the page is refused. A page taken again replaces the old one. Only the class's teachers and the SMT see the pages, through signed links; each page stored or deleted is audited. When the school turns C off, the files service's hourly clean-up deletes its scans once C has been off for 7 days (a grace for a mistaken tap), well inside the 30 days of §5.11. *Built (ASM-9b, ASM-9c):* the markbook's *Scanned paper scripts* panel takes each page with the name covered by a black band on the phone, made grey and about 150 KB, queued offline until sent; with AI moderation on, up to six pages go to the AI with the marking as `scan` evidence, which waits for its own calibration (migration 0232).
- **FR-M7** **Collect mode** for one-phone classrooms (submissions §4.2), with on-time/late against the due date.

*As built (ASM-6c2, 2026-12-06, migration 0095):* while the `moderator_links` legal switch is on, *Sign off marks* has *Moderators outside the school*. The DH or principal chooses the layer (cluster, district, province), signed-off tasks, how many days the link works (1 to 30) and a note, then copies the link (`/moderate/#<secret>`) once; only its hash is kept. Links can be revoked, and the list shows when each expires and how many reports are signed. The moderator needs no account. Their page shows the school, and per task every marked learner by Learner ID only (never nicknames) with the school's mark, feedback and locked work (photos through the files service, which checks the link), and the school's signed moderation. They give their own marks for a sample in their layer (the school's marks never change) and sign a report with an outcome, their name and title. *Print the pack* prints the page. The school reads every layer's report in the markbook. The database checks the switch and the link on every call; switching off or revoking stops an open page at once. Each link and signature is in the audit log (never marks or reports).

*As built (ASM-6c1, 2026-12-06, migration 0094):* under *Sign off marks*, each task with marks has *Moderation* for a DH or the principal who doesn't teach the class. They choose the sample from the marked learners (the page suggests at least 10% and no fewer than 3, strong and weak results; sample sizes are confirmed at P1). For each one they see the teacher's mark and feedback and, while they moderate it, the learner's handed-in work, which the database now lets them see. They record their own mark and a note in the moderation layer: the teacher's marks never change there (H-1). They sign a report with developmental feedback and an outcome (accept, adjust or re-mark) with a recent sign-in, their name typed as on the account and their Staff ID. The teacher sees the report in the markbook, with the moderator's mark beside theirs. For adjust or re-mark they change the marks themselves and tap *I've made the changes*. Sign-off is refused while a moderation is open or waiting for those changes. The audit log keeps who started and signed and the outcome, never marks or the report. Moderators outside the school (FR-Q3, FR-Q5) come with ASM-6c2, behind a legal switch.

*As built (ASM-6b3, 2026-12-06, migration 0093):* where the principal chose to keep admission numbers and formal mode is on, the class's staff and the school's SMT see *Admission numbers* under *Term and year marks*: each learner's nickname, Learner ID and whether a number is saved, never the number. A typed number (letters, digits, / and -, at most 20) goes to the certificate service with a recent sign-in, which locks it with the name key, bound to a new row id, before it reaches the database; *Remove* deletes it. Turning admission numbers off, or withdrawing from formal mode, deletes the school's numbers. *Print the SA-SAMS capture sheet* gives the record sheet's columns with the admission number in place of support comments (the CSV waits for the import format at P1). Both wait for the `named_records` switch, checked by the database. Every save and print is in the audit log (never the number), prints also in `named_prints`. Name key rotation re-locks admission numbers too.

*As built (ASM-6b2, 2026-12-06, migration 0092):* the class's teacher, or a DH or the principal of its school, taps *Print the record sheet* under *Term and year marks*. The button shows only while the `named_records` legal switch is on, and the database checks the switch again on every print. The certificate service (with a sign-in in the last 12 hours) asks the database as the service on the caller's behalf, opens the names in memory and returns an A4 landscape PDF: per learner the Learner ID, full name (blank without the parent's consent for a record name), each formal task's result (rounded %, *Excused* or *Missing (0)*) and an empty column for support comments, 20 learners a page, with a confidential footer. Every print is logged in `named_prints` (who, which class, how many names, never the names) and the audit log. Nothing with names is kept on the phone.

*As built (ASM-6a, 2026-12-06, migration 0090):* a DH or the principal signs off a class's marks for a task (*Sign off marks* on the school's account page) once every learner it is given to is marked, excused or missing. Signing needs a sign-in in the last 12 hours, the name typed as on the account (checked, never stored) and a Staff ID. From then on the database refuses ordinary saves to those marks (FR-R2). The teacher asks for a change with why (10–300 characters, online), and a DH or the principal who didn't ask approves or declines it, with a recent sign-in and their Staff ID (FR-M5). Approving keeps the old mark in the history and the change (old value, new value, why, who asked and who decided) in `mark_changes`. The audit log records who signed and decided, never the marks or why.

*As built (ASM-5b, 2026-12-06, migration 0087):* `task_marks` holds one mark per learner and task given to them, and `task_mark_history` every earlier version. `save_mark` (the class's staff, with a Staff ID) takes marks per question, out of the task's total; rubric levels 1–4 per criterion; or seen / not yet per checklist criterion, as many as the school's rubric has. It works out the percentage itself, as `packages/assess` does, and never takes one from a phone. A task with a hand-in is marked only once the hand-in is authenticated (FR-M2); a paper task with no hand-in can be marked. A non-submission is *excused* with a reason type (illness, family, school, technical, other; left out and re-weighted) or *missing* (counts 0). Each save records the Staff ID and when it was marked (the phone's time, not ahead of the server). Because the markbook works offline, a save names the version it changes, and a newer mark saved on another phone is never overwritten. `release_marks` sends a task's marks to the learners only when every marked learner has feedback (FR-M4); a later change stays released and is kept in the history. The audit log keeps who marked and the version, never the mark or the reason. `my_marks` gives a learner their released marks and feedback, never the Staff ID. FR-M5 (changes after sign-off) comes with the sign-off in ASM-6.

### 5.5 Calculation engine (R12, R13)
- **FR-C1** Term and year marks per the pack; re-weighting; rounding.
- **FR-C2** Every result shows %, code and description.
- **FR-C3** One TypeScript engine (`packages/assess`) on phone and server; unit tests cover every pack and every band boundary.

*As built (ASM-5a, 2026-12-06):* `packages/assess/src/calc.ts`. A task's % comes from a mark out of its total, a rubric (the sum of the levels chosen, 1 to 4, out of 4 per criterion) or a checklist (criteria seen out of all). Each slot is marked, excused (a valid reason: left out and re-weighted), missing (no valid reason: counts 0) or not yet marked (left out of a mark to date and listed as pending). Re-weighting happens among siblings in the pack's year-mark tree, so an excused SBA task leaves the SBA share as it is and an excused examination leaves the year mark from SBA alone. A term mark uses the same tree with only that term's slots. Percentages round half up to a whole number (floating-point dust ignored) before the 7-point code is looked up; the code's description is a translation key (`assess_level_one` to `_seven`, the National Protocol's words). A missing SBA task makes the learner not yet eligible for the examination, until a pack says otherwise. Tests cover every band boundary (x.5 below a band belongs to it) of every marks pack in the repo, full and no marks for every scheme and term, re-weighting, missing and pending. These rules are confirmed with the pilot district with the packs (P1).

### 5.6 Record sheet and digital teacher file (R6, R7, R15)
- **FR-F1** Record sheet per subject, grade and class with every NPA 24(3) field: **Learner ID and full name** (printed by the certificate service, §4.6), dates, tasks, results, support comments. On screen the markbook shows nicknames or first name + initial (Show names), never the full name.
- **FR-F2** Teacher file: teaching plan, assessment plan, formal tasks with memos and evidence requirements, resources, record sheet, intervention notes, pre- and post-moderation reports (AI and human), and the school's current opt-in record.
- **FR-F3** PDF export, available offline except the named record sheet (which needs the certificate service); optional **evidence appendix** (photo thumbnails and code listings per Learner ID) for moderation on paper.

*As built (ASM-6d, 2026-12-06):* *Teacher file* under a class's formal tasks (`teacher_file`, migration 0096), for the class's staff and the school's SMT while formal assessment is on. One call gives the school, EMIS and class; the assessment plan (each programme the class's tasks come from: its approved slots, term, week, type and share, and who approved it); the teaching plan (per term, in week order, each task with its topic, CAPS codes and the lesson it rests on); each task's approved version with the brief, memo, evidence requirements and resources, its opening and due dates, pre-moderation (the Staff ID that approved the version) and sign-off; each learner's result; every signed moderation report of every layer with the sample (teacher's and moderator's marks) and when the teacher made the changes; intervention notes; and the school's current opt-in record. Learners appear by **Learner ID only**; the record sheet with full names stays with the certificate service behind `named_records` (ASM-6b2), and the file says where to print it. The phone keeps the file from the last visit, so it opens and prints offline; it prints from the browser (print or save as PDF, no new dependency), only the file, black on white. **Intervention notes** (`add_intervention_note`, `class_intervention_notes`, `delete_intervention_note`): the class's teacher records support given to a learner (3 to 500 characters, with the Staff ID and date), chosen by nickname on screen, printed by Learner ID; the screen asks for the support given, never a diagnosis, medical details or family matters; only whoever wrote a note removes it (audited). The **evidence appendix** (`teacher_file_evidence`, the class's teacher only) adds each authenticated hand-in's notes, answer-sheet codes, photo thumbnails and programs as MicroPython listings (checked like any imported program) under each task; it needs a connection, since photos and programs come through the files service. Retention of the file's records comes with ASM-6e.

### 5.7 Moderation workflow (formal) (R20)
- **FR-Q1** Pre-moderation: AI task review (if opted in) → the teacher fixes or responds → **DH approves**.
- **FR-Q2** Post-moderation at school: AI first moderation (if opted in) → the teacher responds → **DH final moderation** of the flagged scripts plus a person-chosen sample including unflagged ones → accept / adjust / re-mark → **DH sign-off**. Without the opt-in the DH moderates a sample in the usual way.
- **FR-Q3** Cluster, district and province: the moderation pack carries the **locked submissions**, the AI report (if any) and the school's moderation, **by Learner ID only**; each level moderates in its own layer.
- **FR-Q4** Moderation reports with developmental feedback, signed (typed name, recent sign-in, Staff ID).
- **FR-Q5** Scoped, expiring moderator links and a printable pack.

### 5.8 Reporting (R14, R16)
- **FR-R1** Subject entry per term: %, code, description and comment (AI may draft comment starters from marks only).
- **FR-R2** DH sign-off locks the term.
- **FR-R3** **SA-SAMS capture sheet**: Learner ID, full name and, where stored, admission number, **printed by the certificate service** (§4.6); CSV once the import format is confirmed at P1 (the CSV holds names only if the owner approves that at P1).
- **FR-R4** Parent and learner view in the LoLT; messages only carry a link.
- **FR-R5** Counts into impact reporting (tasks set, marked and moderated, on-time rates, codes by grade), counts only and minimum group size 10; never individual marks.

*As built (ASM-7a, migration 0202):* on a class's *Term and year marks*, once a term has nothing left to mark, *For the report* lets the class's teacher save each learner's term entry: the term % and its code worked out by the engine (as shown above) and an optional comment of up to 300 characters (strengths and what to work on), with their Staff ID. A DH or the principal sees every class term under *Sign off marks* with how many learners have an entry; once every learner has one, they sign the term off with a recent sign-in, their name typed as on their account and their Staff ID (audited without marks or comments), and its entries are locked. Entries go with the formal records: deleted 5 years and 90 days after their year, while `formal_retention` is on. AI comment starters come later; the parent and learner view with ASM-7b, the counts with ASM-7c. Moderation packs (FR-Q3, FR-Q5) were built with ASM-6c2.

*As built (ASM-7b, migration 0203):* once a term is signed off, `/report/` shows each learner (on their phone) their own entries and each parent their children's: the school, class, term, %, code with its description and the teacher's comment, by nickname only. The sign-off puts one message per child in each parent's inbox (kind `report`, in the class's language, so the link opens in the LoLT); it carries only the school, term and year, and links to `/report/` (on WhatsApp, SMS and email too, through the notify service). The page is behind the `formal_assessment` switch like `/plan/`. A WhatsApp template for `report` is written in the back office before that channel sends it.

*As built (ASM-7c, migration 0204):* the nightly statistics count, per learner and the learner's usual splits, formal tasks given (on the due date), marked, excused or missing, moderated (by level), handed in on time or late, and term codes once the term is signed off (`formal_tasks_given`, `formal_tasks_marked`, `formal_tasks_moderated`, `formal_hand_ins`, `formal_codes`). They are measures in the back office's report builder, whose minimum group size of 10 applies to every cell, the gender split included. No mark, percentage, comment or learner is ever stored with a count.

### 5.9 Irregularities
- **FR-I1** A structured log for the SMT and the irregularity committee only; the mark is held. AI may **flag** a possible irregularity (near-identical code, reused photos) but never records one.

*As built (ASM-6e1, 2026-12-06):* `irregularities` (migration 0097). The class's teacher (from the markbook, on one learner) or anyone in the SMT records a possible irregularity on a formal task: a kind (copying, the same photos or program handed in by others, someone else did the task, help the task didn't allow, other) and what happened, as facts (10 to 1000 characters), with their Staff ID. One open record per learner and task. While it is open the mark is **held**: the learner doesn't see it (`my_marks`), and the task can't be signed off (a trigger on sign-off). The teacher sees only that the mark is held (`held_marks`), never the log. The log (`school_irregularities`, under *Sign off marks*) is for the principal and Departmental Heads, who act as the irregularity committee until a province names another. Someone in the SMT other than whoever recorded it decides, with a sign-in in the last 12 hours: **cleared** (the mark stands) or **confirmed**, with the decision and what follows (10 to 1000 characters). A confirmed irregularity never changes a mark by itself: the teacher changes it through marking or the change-after-sign-off route (H-1). The audit log keeps the kind and the state, never the account or the decision. No AI records or decides (§6); AI flags come with ASM-8.

### 5.10 Audit and retention
- **FR-X1** Append-only audit log: AI runs, human decisions on AI findings, opt-in changes, Learner ID issue and links, submissions and locks, prints of named sheets; a Staff ID on every human action.
- **FR-X2** Formal records and evidence kept at least **5 years**, then archived to the school (a download) and deleted from our servers; scans end sooner on opt-out. The M5 dormancy deletion **skips** formal records still under retention and deletes only the informal parts.

*Owner decision (2026-12-06):* **a parent's deletion request overrides the 5-year retention.** When a parent or guardian deletes a child's account, everything goes, formal records included (marks, moderation marks, intervention notes, irregularity records and evidence), as it does today. The school keeps what it printed (the record sheet, the SA-SAMS capture sheet and the teacher file) under its own duty. Retention applies only while the account exists: formal records are kept for 5 years and then archived to the school and deleted, and the dormancy deletion skips them while they are under retention.

*As built (ASM-6e2a, 2026-12-09, migration 0134):* everything here sits behind the **`formal_retention`** legal switch; while it is off, deletion and dormancy work as before. While it is on, the dormancy deletion (the data protection officer's confirmation, or the lock running out) keeps a child's profile while they have formal records under 5 years old (marks or locked hand-ins): the child is linked to no adult and can't sign in, and Privacy → Due for deletion doesn't count them as going. A record counts from its task's due date, or its last mark if later. Once it is 5 years old, the school's **principal** can download it (`formal_archive`: task, class, Learner ID, status, percent, marked date and whether a locked hand-in existed; each download audited) for 90 days; then the certificate service's daily job deletes it (`expire_formal_records`: irregularities, moderations, changes, sign-off, marks, hand-ins and the allocation), intervention notes as old, and any profile kept only for records that now has none (audited as counts). A parent's own deletion still deletes everything at once; separately, and switch or not, deleting a child now deletes their locked formal hand-ins too (before, only unlocked ones went). The archive page for the principal comes with ASM-6e2b.

*As built (ASM-6e2b, 2026-12-09):* under **Sign off marks**, the principal opens **Formal records over 5 years old**: how many records wait and the first date any is deleted, and **Download the archive (CSV)**: one line per learner per task with the Learner ID, task, class, due date, status, percent, marked date, whether a locked hand-in existed and the delete date (cells starting with a formula sign are written as text). Anyone else, or while the switch is off, sees that only the principal can download it once retention is on. No notice yet when records enter the 90-day window.

### 5.11 School enrolment for formal mode and opt-ins
Builds on M5's verified organisations (back office People → Organisations).

1. **The principal starts:** an M5 staff account in a **verified school** (EMIS number), with the new Principal role.
2. **The compliance statement** (`docs/school-compliance-statement.md`, in the LoLT where available) is shown; scroll to the end; version recorded.
3. **Choices:**

| Opt-in | Default | Conditions |
|---|---|---|
| **A. Formal assessment on the platform** | Off | Principal accepts the statement and the data-processing agreement |
| **B. AI first moderation (formal)** | Off | A is on **and district agreement is confirmed** |
| **C. Scanned paper scripts** | Off | B is on; principal confirms parents are told through the school assessment plan |

   Plus whether to **store admission numbers** (default off).
4. **District agreement (for B):** a signed email link to a district official (30 days), with the statement and the school's choices, **Agree / Decline**; reminders at 7 and 21 days; a district view for many schools. Until agreed, B and C stay off.
5. **The opt-in record** (statement version, choices, Staff IDs, dates) appears in Settings, the teacher file and the audit log.
6. **Parent notice:** the school assessment plan says whether AI first moderation and scans are used.

**Withdrawal:** the principal or district can withdraw at any time, from the next task; signed-off marks are never touched; scans for open tasks deleted within 30 days. A material statement change needs re-acceptance; opt-ins re-confirmed each year with the programme.

**Requirements:** FR-E1 enrolment on a verified school · FR-E2 versioned statement · FR-E3 opt-ins enforced by the server · FR-E4 district link, district view, withdrawal · FR-E5 opt-in record · FR-E6 parent notice · FR-E7 re-acceptance and annual check.

**As built (ASM-3a, 2026-12-05):** the statement is the page `/school-statement/` (every paragraph a translation key; its version is checked against the document and the database). On the account page, a verified school's card has a *Formal assessment* panel: its staff see the status and the opt-in record; only the principal accepts (ticking *I have read the statement*, version recorded), chooses admission numbers, and withdraws (migration 0078: `accept_formal`, `set_admission_numbers`, `withdraw_formal`, `formal_status`, `formal_log`; each change logged with the Staff ID and in the audit log). Formal mode counts as on (`formal_active`) only for the current statement version and the current school year, so a new version or a new year asks the principal to accept again (FR-E7). The data-processing agreement isn't written yet: the switch `formal_assessment` stays off until the lawyer signs off both. B, C, the district link and district view (FR-E4) and the parent notice (FR-E6) come with ASM-3b.

**As built (ASM-3b, 2026-12-05):** the principal types a district official's work email and asks for B, and optionally C (which needs the tick *parents are told in the school assessment plan*). The notify service emails a link (`/district/#<secret>`, the secret dropped from the address bar on opening) valid for 30 days, with reminders at 7 and 21 days while there is no answer; a new request replaces an open one. The page lists every school that asked that address, so one official answers for many schools (the district view): they type their name and title and agree or decline, and can later withdraw an agreement with the same link. Agreeing turns B (and C if asked) on; declining, the district withdrawing, the principal turning B off, or the school withdrawing from formal mode turns both off and ends the agreement, so turning B on again needs a new one. The principal can turn C on or off while the agreement stands. Each step is in the opt-in record and the audit log (migration 0080). The school assessment plan says whether AI first moderation and scans are used (FR-E6). Emails wait in the queue until the owner's mailbox host settings are in (the SMTP adapter is built, EMAIL-a, 2026-12-24; `docs/deploy.md` §11).

### 5.12 Learner IDs and Staff IDs
- **FR-L1** Every learner profile and staff account gets an ID (migration for existing ones; created with each new profile). IDs are made on the server; uniqueness enforced by the database.
- **FR-L2** Printable class list of Learner IDs with QR codes (nickname only, no names), for answer sheets, scripts and Collect mode. Reprint any time.
- **FR-L3** Check character on every typed ID.
- **FR-L4** Names and optional admission numbers only through the certificate service (§4.6).

---

## 6. AI moderation

### 6.1 What the AI can see (both modes)
| Evidence | Informal | Formal (opt-in B only) |
|---|---|---|
| Task, learner brief, memo, rubric, mark allocation | ✅ | ✅ |
| Teacher's marks per question or criterion (random ID per run) | n/a | ✅ |
| Submitted code (program, history, run result), typed answers, notes | ✅ | ✅ |
| Photos (after the on-device face check), reduced resolution | ✅ | ✅ |
| Video | ❌ (submissions §3.3) | ❌ |
| Answer-sheet records | ✅ | n/a |
| Scans of paper scripts (name area covered) | n/a | ✅ opt-in C only |
| Names, nicknames, Learner IDs, admission numbers, faces | ❌ never | ❌ never |

All calls go through the **helper service** (ADR-0018), to providers that pass its checklist; no provider that keeps children's work.

### 6.2 Formal: AI first moderation of tasks
Before the DH sees a task, the AI checks CAPS alignment (codes), brief–rubric–memo consistency, mark totals, cognitive demand and variety, language level in the LoLT, alternate-assessment versions, a printable version, no unavailable equipment, and evidence requirements that match the rubric. Findings: **blocking / advisory / OK**, each with a suggested fix. **The DH decides.**
*Built (ASM-8a, migration 0227):* behind the `ai_moderation` legal switch and only for schools with opt-in B (the district's agreement). The helper takes each submitted task under a random run id, with no school or staff names (contact details taken out), and records one finding per area: `caps`, `consistency`, `marks`, `demand`, `language`, `alternates`, `printable`, `equipment`, `evidence`. The SMT sees them beside the task with "Written by AI. AI can be wrong."; the principal or DH records **I agree / I don't agree** per finding (the agreement record §6.5 reads), and approves or returns the task as before. The rubric goes by its id only for now; the calibration gate per task type and caps per school come with ASM-8c.

### 6.3 Formal: AI first moderation of marking
On every learner's work for the task: arithmetic and recording (rules); memo and rubric consistency against code, photos, notes and opted-in scans; consistency across the class; statistical checks; authenticity signals (near-identical code, reused photos) as **flags** only. Output: a report and a suggested sample (all flagged plus a stratified random set including unflagged). The teacher responds, then **the DH moderates**. AI suggestions live only in the `ai_moderation` layer.
*Built (ASM-8b1, migration 0228):* behind the `ai_moderation` legal switch and opt-in B. Once every learner on a task is marked, the class teacher asks for AI moderation. Rule flags are worked out for every learner, free: `same_code` (the same program as another learner's), `same_photo` (a photo used by another learner), `no_evidence` (marked with nothing handed in) and, once the AI has answered, `mark_far` (its percentage 20 or more points from the teacher's). Learners with a locked hand-in and a parent's consent to AI checks (SUB-4) go to the helper one at a time under a random run ID, with the task, memo and the teacher's marks, their program, notes and up to four photos whose faces were checked (`/files/moderate`); the AI answers *agree*, *higher*, *lower* or *unsure*, a percentage, a confidence and a short note, never shown to the learner. The report for the class's staff and the SMT marks the suggested sample: every flagged, unsure or low-confidence (below 0.6) learner, plus one in five of the rest from each third of the marks. The teacher's marks are never changed. *Built (ASM-8b2, migration 0229):* the markbook shows *AI first moderation of your marking* only while the switch is on for the school; the class teacher asks there (and asks again after changing marks), and the class's staff and the DH see each learner's mark beside its flags, the AI's view and whether they are in the sample. The teacher writes a response of at most 300 characters for each learner in the sample (audited); the DH reads it before moderating.

### 6.4 Informal mode: AI as the moderator
- **Lesson submissions and answer-sheet records:** AI checks against the lesson → "AI checked" → progress and badges.
- **Remote build challenges:** AI scores against the published rubric with feedback and a confidence level. **A person confirms** (defaults, owner 2026-11-23, changeable per competition): top **3** per category, entries within **5%** of a cut-off, all low-confidence results, within **3 working days**. Rankings stay provisional until confirmed ("AI moderated, top places confirmed by a person").
- **Appeals:** one tap; a person decides. **Quality sampling:** a monthly random sample reviewed by a person.

### 6.5 Reliability
- **Calibration gate:** AI first moderation goes live for a task type only after it matches human moderators on at least 90% of items in a set already moderated by people (digital, photo-based and scanned evidence calibrated separately). Sets come from **volunteer DHs and teachers** during the build; districts are involved only at the pilot.
- **Agreement tracking:** the DH records agree/disagree per finding; falling agreement switches the task type back to advisory-only or off.
- Versioned prompts and rubrics, reviewed like lessons; bias checks across schools, LoLT, alternate-assessment learners, handwriting and photo quality.

*Built (ASM-8c1, migration 0230):* the helper names its prompt version (`task-1`, `mark-1`) when it takes work, and nothing of a kind (tasks, or marking) and task type, and for marking of an evidence kind (digital, or photo), is handed out until the owner's latest calibration run of that prompt version matched at least 90% (`record_ai_calibration`, audited; the set itself stays with the owner). The DH answers agree or not for each task finding (migration 0227) and the SMT for the AI's view of each learner's mark. Once at least the owner's minimum number of answers is reached and agreement over the last window (default 50) falls below the owner's floor, the task type falls back to the owner's choice: *advisory* (blocking findings show as advisory, and the screens say why) or *off* (nothing new is handed out). The floor starts empty: no fallback until the owner sets it. Scanned evidence has no path yet, so it is never handed out.

*Built (ASM-8c2):* owners record calibration runs, read agreement and the mode per task type and set the floor, window, fallback and caps on the back office's *AI moderation* screen. In the markbook report the SMT answers *I agree* or *I don't agree* for each view of the AI; the task and marking screens say when a task type is advice only or off, and why.

### 6.6 Cost controls
Rule checks first (free); AI only for judgements, batched per task, smallest suitable model, cached per task and memo version; photos at reduced resolution; daily and term caps per school, after which the AI step waits (H-5). Who pays above the free cap is decided by the funding model (on hold).

*Built (ASM-8c1, migration 0230):* a daily and a term (calendar quarter) cap per school counts the tasks and learners the AI looked at or is looking at; at the cap the AI step waits and moderation carries on with people only. Both caps start empty (no cap) until the owner sets them in the back office (ASM-8c2).

---

## 7. Boundary between the platform and the school (SA-SAMS)

| Item | Robots For All | School / SA-SAMS |
|---|---|---|
| Programme, school assessment plan | ✅ produces | approves (SMT) |
| Tasks, memos, rubrics, submissions, moderation evidence and reports | ✅ | — |
| Record sheet, teacher file, opt-in record | ✅ | keeps a copy |
| Learner ID | ✅ issues | may record it |
| Subject term and year marks, codes, comments | ✅ produces | captures |
| Report cards, schedules, RP/NRP | — | ✅ |
| Learner profile; date of birth, ID or LURITS numbers | ❌ never stored | ✅ |
| Gender | Collected at enrolment for impact counts only (impact reporting spec); **never on assessment records** | ✅ |
| Admission number | Optional, encrypted with the name key | ✅ owns it |

---

## 8. Privacy, child safety and security (POPIA)

- **Identifiers our servers read:** the Learner ID and nickname. Names and admission numbers only through the certificate service (§4.6).
- **Gender** (impact reporting) is **never** joined to marks, shown on assessment screens or sheets, put in moderation packs, or sent to AI. Impact reports may count results by gender only as aggregates with the minimum group size of 10.
- **Submissions:** submissions spec §7 (face check, no EXIF, name checks, formal evidence visible to the teacher, DH and scoped moderators only).
- **AI processing:** random ID per run; names stripped; photos only after the face check; scans with name areas covered; calls only through the helper service; providers that don't keep or train on the data.
- **Legal basis:** formal mode: the school is the responsible party; the principal's opt-ins and the data-processing agreement authorise processing; the district agrees to AI first moderation; parents are told through the school assessment plan. Informal mode: the parent's consent at enrolment, which mentions AI checking, appeals and Learner IDs (wording to the lawyer review).
- **Automated decisions (POPIA s71):** formal: a person always decides. Informal: results can be appealed to a person; top places, near-boundary and low-confidence results are confirmed by a person.
- **Access:** row-level security; scoped, expiring moderator and district links; MFA for back-office roles; every action recorded against a Staff ID.
- **Labelling:** "Produced by Robots For All for capture into SA-SAMS", plus the AI moderation status. No claim of DBE endorsement.

---

## 9. Technical architecture

- **Tables:** `policy_pack` (also as content), `formal_enrolment`, `compliance_statement`, `optin_record`, `district_confirmation`, `learner_code` (Learner ID per profile), `staff_code`, `admission_number_ciphertext` (name key), `programme`, `school_assessment_plan`, `task`, `learner_brief`, `evidence_requirement`, `rubric`, `allocation`, `alt_assessment`, `submission` and `submission_item` (submissions spec), `script_scan`, `mark` (append-only, people only), `nonsubmission`, `moderation_layer_mark`, `ai_moderation_run`, `ai_finding`, `competition_confirmation`, `appeal`, `signoff`, `irregularity`, `subject_report`, plus the existing audit log.
- **Database rules:** the AI role cannot write `mark` or read names or Learner IDs; opt-in checks (H-7, H-8); competition results can't be published while confirmations are missing; a locked `submission` cannot be updated or deleted except by the retention job.
- **Certificate service** gains two documents: the record sheet and the SA-SAMS capture sheet (same rules as certificates: decrypt in memory, stream, no-store, logged by count; the name-leak test extended to both).
- **Moderation service:** a queue → rule checks → batched AI calls through the helper service.
- **Packages:** `packages/assess` (packs, calculation engine), `packages/moderation`, `packages/submit` (submissions spec). Learner and Staff ID generation in `packages/db` (server) with the check-character check shared.
- **Content:** `content/assessment-packs/<phase>/<year>.json` (checked), the compliance statement as an i18n page from `docs/school-compliance-statement.md`.

## 10. AI opportunities and limits
Allowed: first moderation of tasks and marking (opt-in), informal checking of lessons and challenges, irregularity flags, comment starters from marks, drafting tasks for the teacher to edit. **Not allowed:** setting or changing a formal mark, deciding eligibility or promotion, recording an irregularity, signing off, publishing competition places or contributor shares without a person.

## 11. Cost, accessibility and scale
- **Core, always free (CLAUDE.md non-negotiable 6):** programme, tasks, markbook, record sheet, teacher file, Learner IDs, the submission kit and Collect mode, rule-based and people-only moderation, informal AI checks within the free cap, appeals.
- **Funding-model candidates** (decided by the funding model, on hold): AI first moderation above a free cap, scan processing, storage above the per-learner quota, district dashboards and moderation workspace, bulk SA-SAMS tools.
- Collect mode lets one phone serve a class; paper works everywhere; one district screen serves many schools.

## 12. Risks
| Risk | Mitigation |
|---|---|
| Weighting conflict (§2.4) | Pack data marked pending; confirmed at P1; disclosed in the statement |
| District doesn't respond | People-only moderation is fully compliant; reminders; district batch view |
| Principal opts in without understanding | Plain-language statement, scroll to end, version recorded, annual re-confirmation, parent notice |
| Someone pretends to be a principal or district official | Verified organisations, Principal role granted by the school admin, signed expiring links, audit by Staff ID |
| Full names leak from the record sheet | Printed only by the certificate service; never stored in the browser; name-leak test covers both sheets; prints logged |
| Robots For All holds the name key | Vaulted Cloudflare secret, two offline copies, yearly rotation (M5); stated plainly in the compliance statement |
| Photos show children | On-device face check and blur; no video until S6, then never public or to AI |
| Copied code or reused photos | History, fingerprints, near-duplicate checks → flags for a person |
| Data cost of uploads | 150 KB photos, data estimate, zero-rated domain |
| People accept AI findings without checking | Agree/disagree required; unflagged scripts in the sample; agreement monitoring |
| AI wrong or biased | Calibration gates, low-confidence to people, bias checks |
| Scale of the work | Queued with the kit in small steps; formal parts tested on test schools and volunteer DHs until the pilot |

## 13. Roadmap

**Build phase** (no district involvement until the platform is complete; owner decision 2026-11-23). Queued **together** with the submission kit (owner 2026-11-30); exact order and wording in `docs/next.md`:

| Step | Scope |
|---|---|
| **ASM-1** | Learner IDs and Staff IDs (migration, printing, check character); Principal and DH roles |
| **ASM-2** | Policy pack format and checks; Gr 4–6 pack (Table 4-9, 60:40 pending); Gr 7–9 pack from the gazetted Senior Phase Section 4 (pending); Foundation Phase pack linking Junior observations; rubric library |
| **ASM-3** | Formal enrolment: compliance statement, opt-ins A/B/C, admission-number choice, district link and view (test district), opt-in record |
| **ASM-4** | Programme, SMT approval, plan publishing; tasks, briefs, evidence requirements, allocation, alternate assessment |
| **ASM-5** | Offline markbook with side-by-side evidence, authentication, calculation engine, non-submission and eligibility |
| **ASM-6** | Record sheet and SA-SAMS capture sheet through the certificate service; teacher file with evidence appendix; people-only moderation; sign-off; irregularity log; retention |
| ⏸ | Volunteer DH review: a term run end to end without AI |
| **ASM-7** | Subject reports, parent and learner view, counts to impact reporting; cluster and district moderation packs |
| **ASM-8** | AI first moderation (tasks and marking) through the helper service; calibration gate; agreement tracking |
| **ASM-9** | Script scans (opt-in C) |

**Pilot phase** (once the platform is complete):

| Step | Scope |
|---|---|
| **P1** | Approach a pilot district: the district reviews the compliance statement first; confirm the weighting, the SA-SAMS import format, moderation sample sizes and acceptance of AI first moderation; update packs and statement to v1.0 |
| **P2** | Pilot schools enrol live; a real district confirms; one term run end to end into SA-SAMS; a cluster moderation runs |

## 14. Acceptance criteria
- Gr 5 programme: 8 formal tasks from the pack, each with source and status; changing the pack's weighting changes calculations with no code release.
- Every learner profile and staff account has exactly one ID; the check character rejects typos; no personal data encoded; a Learner ID never signs anyone in.
- The record sheet and SA-SAMS capture sheet show full names only in the certificate service's PDF, only for the class's teachers, DH and principal; the name-leak test passes with both sheets; the database, logs, browser storage and AI payloads contain no names.
- Formal mode stays locked until a verified school's principal accepts the statement; B needs an active district confirmation; C needs B; the server rejects AI runs and scans without them; withdrawal works as specified; the school assessment plan shows the matching notice.
- A programme can't be published before SMT approval; a task can't open before its brief.
- A learner hands in code and 2 photos offline for a formal task; the checklist was visible first; on time or late shows; the teacher marks side by side; authentication locks it; a second opportunity reopens the kit for that learner only.
- Collect mode: 30 learners' builds collected on one phone offline; team members each credited.
- Unauthenticated evidence doesn't count; left-out tasks re-weight; absence without a valid reason sets the eligibility flag.
- The AI role cannot write `mark`; a formal mark changes only through a person with a reason and Staff ID; with AI off the formal workflow completes.
- Competitions: with the defaults, top 3, within 5% and low-confidence entries need a person before publishing; overdue confirmations alert.
- Codes are correct at every band boundary.
- Gender never appears on any assessment screen, sheet, pack or AI payload.

## 15. Tests
- Unit: calculations, re-weighting, codes, eligibility, rule checks, opt-in logic, competition rules, ID generation and check character, evidence requirements, locking, late flags, photo fingerprints.
- AI evaluation: calibration per task type; bias checks; regression on prompt or model change.
- End-to-end: verified school → principal → statement and opt-ins → programme → plan → task with evidence → learner submits / Collect mode → mark side by side → authenticate and lock → DH moderation → sign-off → record sheet PDF → SA-SAMS sheet; second opportunity; withdrawal; competition confirmation.
- Security: row-level security (AI role can't read IDs or names; locked submissions immutable), expired district links, payload checks for names, IDs and faces, the name-leak test.
- People checks (`docs/test-plan.md`): a Grade 4 learner hands in a build unaided; a teacher collects a class on one phone; a volunteer principal explains back what they opted into; a volunteer DH runs a term and rates the AI report; the lawyer reviews the compliance statement and consent wording.

## 16. Decisions

**Settled 2026-11-23:** district agreement as an opt-in at enrolment after the statement; a person confirms top competition places (top 3, 5%, 3 working days); scans as opt-in C; admission numbers optional and encrypted; free vs paid set by the funding model; pilot district approached once the platform is complete; one way to hand in work.

**Settled 2026-11-30 (owner):**
1. **Identity reuses M5:** one sign-in, one vaulted name key; a printed Learner ID and Staff IDs; the school key is dropped.
2. **Full names on the record sheet and SA-SAMS capture sheet, printed only** by the certificate service.
3. **Photos first, video later** (submissions S6).
4. **Kit and formal assessment queued together.**

**Parked until P1:** the weighting confirmation, the SA-SAMS import format (and whether its CSV may carry names), district moderation sample sizes.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-23 | First draft from the Coding and Robotics CAPS |
| 0.2 | 2026-11-23 | Rebuilt on the National Protocol for Assessment: source ranking, weighting conflict, compliance matrix, SA-SAMS boundary |
| 0.3 | 2026-11-23 | AI moderator in informal mode; AI first and person final moderator in formal mode; rules H-1 to H-6 |
| 0.4 | 2026-11-23 | Opt-ins at enrolment with district agreement and compliance statement; H-7, H-8; people confirm top competition places; scans as opt-in C |
| 0.5 | 2026-11-23 | Learner ID and Staff ID; learner cards; school key; competition defaults; free vs paid moved to the funding model; build and pilot phases |
| 0.6 | 2026-11-23 | Plain-text name fallback dropped; admission numbers optional and encrypted; one submission kit for assignments and lessons |
| 0.7 | 2026-11-30 | Brought into the repo and fitted to M5, M6, Junior, impact reporting and the gazetted Senior Phase. Owner: identity reuses M5 (school key and learner sign-in cards dropped; Learner ID identifies, never signs in); full names on the record sheet and SA-SAMS sheet printed only by the certificate service; video later; queued together with the kit. Gender kept out of assessment. Signing uses a recent sign-in and typed name instead of a PIN. Steps renumbered ASM-1 to ASM-9 |
| 0.8 | 2026-12-03 | Weighting table: the draft GET CAPS Amendments (Intermediate Phase, abridged Section 4, draft 7) show 75 : 25 for other Intermediate Phase subjects; Coding and Robotics isn't covered, so the pack stays pending |
| 0.9 | 2026-12-03 | Senior Phase Table 4-12 from the owner's uploads: two versions (2024: CASS 40 : final 60 with mini practical tasks; 2025: SBA 60 : exam 40, 8 tasks); pack default the 2025 revision, the 2024 edition stored as an alternative, both pending |
