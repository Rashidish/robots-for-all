# Spec: Teacher professional development (SACE-endorsed courses)

> **Version:** 0.1 · **Date:** 2026-11-29 · **Owner:** Rashid Ishmail · **Status:** Approved in principle (owner, 2026-11-29: build our own courses; first two courses chosen); two research sources still to read (§4.3)
> Depends on: lesson format and player (ADR-0004), M5 accounts (teachers), the certificate service (`apps/cert`, ADR-0015), the M6 helper rules (CLAUDE.md §8), CAPS reference (`docs/specs/caps-reference.md`, `docs/caps-foundation-codes.md`, `docs/caps-senior-codes.md`), back office (`docs/specs/back-office.md`), impact reporting (teachers' measures).

## 1. Purpose

Most teachers asked to teach Coding and Robotics have never been trained for it. A scoping review of South African Coding and Robotics found **inadequate teacher preparation** and limited infrastructure to be the main barriers to equity (Tshidi & Dewa, *Journal of Education* 96, 2024).

Robots For All will offer its **own free, self-paced, online courses for teachers**, endorsed by **SACE** (the South African Council for Educators), so that finishing a course earns teachers **professional development (PD) points**. Teachers must earn 150 PD points every three years across Type 1 (teacher-initiated), Type 2 (school-initiated) and Type 3 (externally initiated) activities. Our courses are **Type 3**, and the provider reports Type 3 points on the teacher's behalf.

**Owner decisions (2026-11-29)**
1. **Build our own courses** rather than link to outside courses (an outside site isn't zero-rated, and its courses don't follow CAPS or earn SACE points through us).
2. **The owner registers a legal entity** to apply to SACE as the provider. It must not be United Siyafunda NPC.
3. **Course 1:** *Teaching Coding and Robotics with CAPS (Grades R–9)*.
4. **Course 2:** *AI and robotics in the classroom, with CAPS*, aligned with the research the owner supplied (§4.3).

**Assumption challenged: free courses still need a business.** Endorsement makes us report points, accept SACE's checks and keep records. That is ongoing work. It's worth it: PD points are the strongest reason a busy teacher finishes a course, and every trained teacher brings a class to the platform. Later, schools or districts may fund facilitated versions (§11); the self-paced course stays free.

## 2. SACE requirements (from SACE's published forms, 2026)

| Requirement | What we do |
|---|---|
| **Provider approval.** A provider is either Category A (accredited by a Quality Council, automatic approval) or Category B (not accredited; must meet SACE's criteria). | Apply as **Category B** with Provider Application Form A, once the entity is registered. |
| **Activity endorsement**, one application per course. Forms differ for **2 hours to 5 days** and for **6 days and longer**. Each application is evaluated by three evaluators. | Each course is sized at **10–15 hours** (the 2-hours-to-5-days form). |
| **Course profile:** provider, course name, purpose, outcomes, duration, admission criteria, target group (phase, grade, subject), content, teaching methods, how outcomes link to content and assessment, assessment methods, mode (face to face, mixed, **online**). | The course file (§6) holds every field; the back office prints the application profile from it (§7). |
| **Alignment with the 10 Professional Teaching Standards** (required for all programmes from 2026). | Each module's outcomes map to the standards in a table in the course file; the reviewer checks it. |
| **Monitoring and evaluation:** how feedback is collected from participants (content, method, pace). | A feedback form at the end of each module and the course (§5). |
| **Facilitation profile:** who presents and where. | Course authors and reviewers named; online delivery; a monitored discussion space later (§10). |
| **Reporting:** the provider reports teachers' participation and PD points to SACE through the register or the provider Self Service Web-Portal. | Completion records and a SACE report export (§5, §7). |
| **Monitoring visits:** the provider accepts SACE site visits, virtual or face to face, and listing in the SACE catalogue. | A **SACE reviewer account** (read-only) on the courses and records. |
| **Copyright:** declare all sources; no plagiarism. | Every course has a sources list; only our own words, open-licensed material or short quotes with credit. |
| **Withdrawal:** SACE can withdraw approval at once for non-compliance. | Compliance checklist in the back office; yearly review. |
| **Application windows** open a few times a year (for example 15 January to 11 February 2026). Applications go to provider@sace.org.za. | Target the **January 2027** window; confirm dates and any fee with SACE. |

*(People check: the owner confirms every row with SACE before applying, using the current forms and the Provider Guideline.)*

## 3. Users and journeys

- **A Grade 4 teacher** signs up (teacher account, M5), opens **Teacher courses → Teaching Coding and Robotics with CAPS**, and works through it on her phone over two weeks, mostly offline. She tries one lesson with her class and writes a short reflection. She finishes the final check, fills in the feedback form, and gets a certificate. If she gave her **SACE registration number**, her points are reported to SACE in the next monthly report.
- **A teacher without a SACE number** (or who doesn't want points) still gets the course and certificate. Nothing is reported.
- **A SACE monitor** signs in with a read-only reviewer account and sees the course, its outcomes and the anonymised completion counts.
- **The provider admin** (owner) sees completions, feedback and the monthly SACE report in the back office.

## 4. The two courses

### 4.1 Course 1: Teaching Coding and Robotics with CAPS (Grades R–9)
About 12 hours; self-paced, online and offline; for any teacher of Grades R–9.

| Module | What teachers learn and do |
|---|---|
| 1. The CAPS subject | The three content areas (coding, robotics, digital concepts), the codes C.1–C.7, R.1–R.7, D.1–D.10, how levels rise from Grade R to Grade 9, time per area, and the term plans. |
| 2. Unplugged first | Teaching algorithms, patterns and debugging with no devices: arrow cards, floor grids, the Junior missions. |
| 3. Cardboard robotics with no budget | Mechanisms with free materials (the Machines library), safety (knives, glue guns, batteries), a class kit list. |
| 4. Block coding and the micro:bit | The editor and the on-screen micro:bit; PRIMM (Predict, Run, Investigate, Modify, Make); radio and sensors for Grades 7–9; when there's one phone for a class. |
| 5. Assessing Coding and Robotics | Answer sheets, "I can" items, rubrics for builds, CAPS assessment, recording without paperwork overload. |
| 6. Inclusive, multilingual teaching | Reading-free activities, home languages, pairs and groups, learners with disabilities. |
| Practice task | Teach one Robots For All lesson to a class; upload a short reflection (text, no learner photos or names). |
| Final check | 15 questions; 70% to pass; retries allowed. |

### 4.2 Course 2: AI and robotics in the classroom, with CAPS
About 10 hours; for teachers of Grades 4–9 (Grades R–3 teachers welcome).

| Module | What teachers learn and do |
|---|---|
| 1. What AI is, and isn't | How a robot "decides" (sensors, rules, learning from data); simple, honest language for learners; CAPS R.1 (Grade 7: a simple idea of AI making decisions). |
| 2. AI and robots in the world | Types of AI robots and assistants (CAPS R.2, Grade 9), their effects on jobs and society, ethics, privacy and bias (CAPS R.4, Grade 8). |
| 3. What learners need now | Which skills matter more when AI can do many tasks (judging AI output, asking good questions, design thinking, ethics, collaboration), and how that changes our lessons. |
| 4. AI as the teacher's helper | Using AI to plan, explain and troubleshoot (our helper and others), checking its answers, never putting learner names or personal data into AI (POPIA), and AI's limits in low-resource classrooms. |
| 5. Integrity and assessment with AI | Spotting AI-written work, designing tasks AI can't simply do (builds, live demos, reflections), class rules for AI use. |
| 6. Teaching AI with robots | Classroom activities: a rule-based robot vs one that "learns"; sorting data; the micro:bit making a decision from a sensor; an ethics debate. |
| Practice task | Plan and teach one AI activity; reflect on what learners understood and what worried them. |
| Final check | 15 questions; 70% to pass. |

### 4.3 Research the courses are aligned with (owner's sources)

| Source | What it tells the courses | Status |
|---|---|---|
| OECD (2025), *What should teachers teach and students learn in a future of powerful AI?* (Education Spotlights no. 20) | Curricula must rethink which competencies gain or lose importance as AI capabilities grow, and how content order and learning experiences change. Shapes Course 2 module 3. | Summary read |
| Tshidi, M. & Dewa, A. (2024), *The promise and peril of Coding & Robotics education in South Africa: a scoping review of teacher preparation and GenAI's potential for delivering equity*, Journal of Education 96, 140–164 | Teacher preparation and infrastructure are the main barriers; GenAI can complement scarce resources and support teachers. Shapes Course 1 (preparation) and Course 2 module 4 (AI as helper, with limits). | Abstract read |
| *Education Sciences* (MDPI) 2026, 16(7), 1008 | — | **To read** (needs the owner's approval to open) |
| *Frontiers in Education* (2025), doi 10.3389/feduc.2025.1541543 | — | **To read** (needs the owner's approval to open) |

Before the course content is written (TPD-3), the planning chat reads all four in full, updates this table, and adjusts the modules. Each course's sources list cites them.

## 5. Functional requirements

| ID | Requirement |
|---|---|
| PD-1 | **Teacher courses** area for signed-in teachers, coaches and adult learners: course list, progress, continue where I left off. |
| PD-2 | **Course format:** a course is a folder of modules; each module is a short lesson page (Markdown, our lesson format with a teacher audience) with a few check questions. Words through i18n; offline like lessons. |
| PD-3 | **Practice task:** a reflection (text, up to 300 words), with a warning not to include learner names or photos. Stored with the teacher's record; reviewed only if a check flags it. |
| PD-4 | **Final check:** questions from a bank, 70% to pass, retries allowed, marked on the device and recorded when online. |
| PD-5 | **Feedback form** after each module and at the end (content, method, pace, usefulness; 1–5 plus one optional comment). Anonymous in reports. |
| PD-6 | **Hours recorded:** time on modules estimated from progress (not tracked by the second), for the course's notional hours. |
| PD-7 | **Certificate** from the certificate service: teacher's name as they enter it for the certificate, course, date, hours, and "SACE-endorsed, PD points N" once endorsed; checkable on `/verify/`. |
| PD-8 | **SACE number:** optional, entered only by teachers who want points, with consent; validated for format; used only for the SACE report. |
| PD-9 | **SACE report:** monthly export of completions with SACE numbers, in the format SACE asks for, downloaded by the provider admin and submitted through SACE's portal. |
| PD-10 | **SACE reviewer account:** read-only access to courses, outcomes, standards mapping, feedback summaries and anonymised completion counts. |

## 6. Technical notes

- Courses live in `content/courses/<id>/` (`course.json` with the SACE profile fields and the standards mapping; `modules/<n>.md`; `questions.json`; `sources.md`), validated by Zod like lessons; reviewed and published through the back office like lessons.
- Records (progress, scores, reflections, feedback, SACE number) are teacher data in Supabase under row-level security, synced offline-first like M5 records.
- No new dependencies.

## 7. Back office

- **Content → Courses:** review and publish courses like lessons, with a checklist (outcomes, standards mapping, CAPS accuracy, sources and copyright, safety, plain language).
- **Courses → Endorsement:** SACE status per course (draft, applied, endorsed with PD points and dates, renewal due); prints the activity application profile from `course.json`.
- **Courses → Reports:** completions, pass rates, feedback summaries, the monthly SACE export (PD-9), and the reviewer account (PD-10).
- New role **PD manager** (or owner) for endorsement and reports.

## 8. Security, privacy and child safety

- **New personal data (teachers, adults):** name for certificates, optional SACE number, scores, reflections. Legal basis: consent. Kept while the account exists; the SACE export sends only what SACE needs.
- **No learner data:** reflections warn against learner names; the practice task never asks for learner photos.
- **AI:** Course 2 teaches the platform's own AI rules; nothing in the courses sends teacher data to AI.
- **Threat notes:** the SACE number is a personal identifier, so it's encrypted at rest and only the PD manager or owner can export it. Exports and reviewer sign-ins go in the audit log.

## 9. Acceptance criteria

- [ ] A teacher completes a course offline and online; progress syncs; the certificate shows on `/verify/` (e2e).
- [ ] The final check needs 70%; feedback is required before the certificate (unit, e2e).
- [ ] The SACE number is optional, format-checked, and appears only in the SACE export (unit, database test).
- [ ] The SACE reviewer account sees courses and anonymised counts, nothing else (database test).
- [ ] People checks: SACE requirements confirmed with SACE; both courses reviewed by a practising Coding and Robotics teacher; a pilot group of teachers completes Course 1 before applying.

## 10. Work plan

One PR per step; ⏸ marks a stop for review.

1. **TPD-1: course format and player** (PD-1, PD-2, PD-4, PD-5, PD-6): `content/courses`, Teacher courses area, checks, feedback, offline.
2. **TPD-2: practice tasks, certificates and SACE number** (PD-3, PD-7, PD-8).
3. **TPD-3: Course 1 content** (§4.1), `in_review`, with sources and the standards mapping.
4. **TPD-4: Course 2 content** (§4.2) after the planning chat has read all four sources (§4.3), `in_review`.
5. **TPD-5: back office** (§7): Courses review, Endorsement, Reports, SACE export, reviewer account.
6. ⏸ **Owner review** of both courses, then a pilot with teachers.
7. **SACE application** (owner, §12): Provider Form A and one activity form per course, in the next window.

Later: a moderated discussion space per course, facilitated cohorts for districts, more courses (Junior teaching, assessing robotics projects, cardboard robotics deep dive).

## 11. AI · Revenue · Risks

**AI**
- The back office drafts modules and questions from the CAPS reference and our lessons (reviewed).
- The helper answers teachers' questions inside a course.

**Revenue**
- Self-paced courses stay free.
- Facilitated cohorts for districts, NGOs or CSI programmes can be paid or sponsored.
- Course completions are a strong impact measure for funders.

**Risks**
- **SACE rejects or delays endorsement.** Mitigation: follow the Provider Guideline closely, pilot first, apply early in a window.
- **Course content dates quickly (AI).** Mitigation: yearly review of Course 2; sources dated.
- **Reporting burden.** Mitigation: the monthly export does the work.

## 12. Owner actions

1. **Register the legal entity** that will be the SACE provider (not United Siyafunda NPC).
2. **Confirm with SACE** (provider@sace.org.za): the current forms, the 2027 windows, any fee, and the report format.
3. **Approve the two sources** for reading (§4.3), so the planning chat can finish the Course 2 alignment.
4. **Find a pilot group** of teachers for Course 1.
5. **Apply** in the window after the pilot.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version: our own SACE-endorsed courses; Course 1 (Coding and Robotics with CAPS) and Course 2 (AI and robotics with CAPS); SACE requirements; platform, back office, reporting; two research sources still to read |
