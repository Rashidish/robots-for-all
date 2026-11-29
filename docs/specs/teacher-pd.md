# Spec: Teacher professional development (SACE-endorsed courses)

> **Version:** 0.3 · **Date:** 2026-11-29 · **Owner:** Rashid Ishmail · **Status:** Approved in principle (owner, 2026-11-29: build our own courses; first two courses chosen; Course 1 covers Grades R–9 through phase pathways)
> Depends on: lesson format and player (ADR-0004), M5 accounts (teachers), the certificate service (`apps/cert`, ADR-0015), the M6 helper rules (CLAUDE.md §8), CAPS reference (`docs/specs/caps-reference.md`, `docs/caps-foundation-codes.md`, `docs/caps-senior-codes.md`), back office (`docs/specs/back-office.md`), impact reporting (teachers' measures).

## 1. Purpose

Most teachers asked to teach Coding and Robotics have never been trained for it. A scoping review of South African Coding and Robotics found **inadequate teacher preparation** and limited infrastructure to be the main barriers to equity (Tshidi & Dewa, *Journal of Education* 96, 2024).

Robots For All will offer its **own free, self-paced, online courses for teachers**, endorsed by **SACE** (the South African Council for Educators), so that finishing a course earns teachers **professional development (PD) points**. Teachers must earn 150 PD points every three years across Type 1 (teacher-initiated), Type 2 (school-initiated) and Type 3 (externally initiated) activities. Our courses are **Type 3**, and the provider reports Type 3 points on the teacher's behalf.

**Owner decisions (2026-11-29)**
1. **Build our own courses** rather than link to outside courses (an outside site isn't zero-rated, and its courses don't follow CAPS or earn SACE points through us).
2. **The owner registers a legal entity** to apply to SACE as the provider. It must not be United Siyafunda NPC.
3. **Course 1:** *Teaching Coding and Robotics with CAPS (Grades R–9)*, with a shared core and a pathway for each phase, so it fits Foundation, Intermediate and Senior Phase teachers alike (owner, 2026-11-29).
4. **Course 2:** *AI and robotics in the classroom, with CAPS*, aligned with the research the owner supplied (§4.3).

**Assumption challenged: free courses still need a business.** Endorsement makes us report points, accept SACE's checks and keep records. That is ongoing work. It's worth it: PD points are the strongest reason a busy teacher finishes a course, and every trained teacher brings a class to the platform. Later, schools or districts may fund facilitated versions (§11); the self-paced course stays free.

## 2. SACE requirements (from SACE's published forms, 2026)

| Requirement | What we do |
|---|---|
| **Provider approval.** A provider is either Category A (accredited by a Quality Council, automatic approval) or Category B (not accredited; must meet SACE's criteria). | Apply as **Category B** with Provider Application Form A, once the entity is registered. |
| **Activity endorsement**, one application per course. Forms differ for **2 hours to 5 days** and for **6 days and longer**. Each application is evaluated by three evaluators. | Each course is sized at **10–15 hours** (the 2-hours-to-5-days form). Course 1 is submitted as **three activities, one per phase** (core + pathway, about 12 hours each), so each phase certificate carries its own PD points; ask SACE to confirm this is acceptable and how points apply when a teacher repeats the shared core. |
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

### 4.0 Design principles (from the research in §4.3)
- **Scaffolded, not self-guided.** Every module gives a worked example, then a guided try, then the teacher's own try. A review found scaffolded robotics training raised teachers' confidence significantly more than self-guided training (Ameer, Ng & Kewalramani, 2026).
- **Practice in a real class.** Each course ends with a lesson taught to the teacher's own class and a reflection, because teachers need structured chances to practise AI and robotics teaching, not only read about it (same review).
- **Sustained, not one-off.** South African professional development for this subject is often short and disconnected from schools, and teachers in remote schools feel isolated (Tshidi & Dewa, 2024). So each course has a **30-day follow-up** (a second short reflection after more teaching) and, later, a moderated teacher circle (§10).
- **Built for schools with no computer lab.** Nearly 16,000 schools reportedly have no dedicated computer lab (Tshidi & Dewa, 2024). Every activity works unplugged, with cardboard, or on one phone for a class.
- **Pedagogy first, then tools.** Training covers how to teach with a tool, not only how the tool works (Tshidi & Dewa, 2024).
- **Linked to the curriculum.** Every module names the CAPS codes it serves, as reviews recommend aligning AI and robotics resources with curriculum guidelines (Ameer et al., 2026).

### 4.1 Course 1: Teaching Coding and Robotics with CAPS (Grades R–9)
About 12 hours (6 core + 6 in one pathway); self-paced, online and offline. **For teachers of any grade from R to 9**: everyone takes the core, then **one phase pathway** for the grades they teach. Teachers who teach across phases may take a second or third pathway; the core is done once and counts for every pathway.

**One certificate per phase (owner decision, 2026-11-29).** Not all teachers teach all grades, so each pathway completed earns **its own certificate**: *Teaching Coding and Robotics with CAPS: Foundation Phase (Grades R–3)*, *…: Intermediate Phase (Grades 4–6)*, *…: Senior Phase (Grades 7–9)*. Each shows the core plus that pathway (about 12 hours), the date, and its SACE PD points once endorsed. A teacher who later adds a phase gets a new certificate for it without repeating the core.

**Core (all teachers, about 6 hours)**

| Module | What teachers learn and do |
|---|---|
| C1. The CAPS subject from Grade R to 9 | The three content areas, the codes C.1–C.7, R.1–R.7, D.1–D.10, how the same codes rise in level from Grade R to Grade 9, time per area, and how to read a term plan. |
| C2. Computational thinking, unplugged | Algorithms, decomposition, patterns and debugging with no devices: arrow cards, floor grids, sorting games. |
| C3. Teaching with no lab | One phone for a class, projector mode, printed handbooks and answer sheets, offline use, group roles, safe storage of kits. |
| C4. Assessing Coding and Robotics | "I can" items, answer sheets, rubrics for builds and code, CAPS assessment, keeping records light. |
| C5. Inclusive, multilingual teaching | Reading-free activities, home languages, pairs and groups, learners with disabilities. |

**Then one pathway (about 6 hours each)**

| Pathway | Modules | Practice task |
|---|---|---|
| **Foundation Phase (Grades R–3)** | F1. Picture coding and the Junior missions (arrows, turns, repeats) · F2. Floor robots and story missions; robots and their parts (R.1–R.3) for young learners · F3. Observing and recording learning without written work | Teach one Junior mission set; reflect |
| **Intermediate Phase (Grades 4–6)** | I1. Cardboard mechanisms with free materials (the Machines library), safety · I2. Block coding with PRIMM and the on-screen micro:bit; Microcontroller basics · I3. The virtual robot: the 2D simulator, courses and debugging | Teach one Phase 1 or Phase 2 lesson; reflect |
| **Senior Phase (Grades 7–9)** | S1. The micro:bit in depth: sensors, radio between two micro:bits, the Grade 7–9 blocks (CAPS Table 2-8) · S2. Electronics with crocodile clips, breakout boards and motor drivers, battery safety (CAPS Table 2-9) · S3. Design thinking projects (R.5), digital concepts (networks, IoT, digital citizenship: D.1–D.6) | Teach one Grade 7–9 lesson (for example the radio rhino collar); reflect |

**Every pathway ends with:** the final check (15 questions: 8 core, 7 pathway; 70% to pass), the feedback form, and the 30-day follow-up reflection.

### 4.2 Course 2: AI and robotics in the classroom, with CAPS
About 10 hours; for teachers of Grades 4–9 (Grades R–3 teachers welcome).

| Module | What teachers learn and do |
|---|---|
| 1. What AI is, and isn't | How a robot "decides" (sensors, rules, learning from data); simple, honest language for learners; CAPS R.1 (Grade 7: a simple idea of AI making decisions). |
| 2. AI and robots in the world | Types of AI robots and assistants (CAPS R.2, Grade 9), their effects on jobs and society, ethics, privacy and bias (CAPS R.4, Grade 8). |
| 3. What learners need now | Which skills matter more as AI grows (judging AI output, asking good questions, design thinking, ethics, collaboration), and how that changes our lessons (OECD, 2025). |
| 4. AI as the teacher's helper | Using AI to plan, explain, give feedback on code and troubleshoot; checking its answers because they can be wrong, biased or generic; never putting learner names or personal data into AI (POPIA); what to do when there's no internet. |
| 5. Teachers and AI: who does what | Human–AI partnership: the teacher stays in charge and present; AI as a blended-learning tool or assistant, not a replacement; honest discussion of worries about jobs and change (Malik & Shah, 2025). |
| 6. Integrity and assessment with AI | Spotting AI-written work, redesigning tasks to reward thinking (builds, live demos, reflections), class rules for AI use, avoiding over-reliance that weakens learners' computational thinking (Tshidi & Dewa, 2024). |
| 7. Teaching AI with robots | Classroom activities: a rule-based robot vs one that "learns"; sorting data; the micro:bit deciding from a sensor; spotting bias in AI output; an ethics debate. |
| Practice task | Plan and teach one AI activity; reflect on what learners understood and what worried them; 30-day follow-up. |
| Final check | 15 questions; 70% to pass. |

### 4.3 Research the courses are aligned with (owner's sources)

| Source | What it tells the courses |
|---|---|
| OECD (2025), *What should teachers teach and students learn in a future of powerful AI?* (Education Spotlights no. 20) | Curricula must rethink which competencies gain or lose importance as AI grows, and how learning experiences change. → Course 2 module 3. *(Read from the OECD summary; the PDF couldn't be opened.)* |
| Tshidi, M. & Dewa, A. (2024), *The promise and peril of Coding & Robotics education in South Africa: a scoping review of teacher preparation and GenAI's potential for delivering equity*, Journal of Education 96, 140–164 | Teachers lack subject expertise; PD is short, unsustained and isolating; many schools have no lab. GenAI can personalise teacher learning, generate exercises and give feedback, but can widen gaps, be wrong or biased, and weaken thinking if over-used. Recommends pedagogy-focused AI training, sustained learning communities, redesigned assessment and ethical guidelines. → §4.0, Course 1 core C3, Course 2 modules 4 and 6. |
| Ameer, B., Ng, A. & Kewalramani, S. (2026), *Preservice teachers' perceptions of AI and robotics-based practices in contemporary STEM teaching: a scoping review*, Education Sciences 16(7), 1008 | Teachers are positive but have little experience; AI use is basic; scaffolded robotics training beats self-guided; align resources with curriculum; give structured practice; teach human–AI partnership and how to spot biased AI output. → §4.0, Course 2 modules 5 and 7. |
| Malik, M. A. & Shah, R. (2025), *AI teachers (AI-based robots as teachers): history, potential, concerns and recommendations*, Frontiers in Education 10 | Many teachers are wary of AI teaching robots (job security, change); infrastructure and expertise are hurdles in developing countries; use AI mainly for blended learning or as a co-teacher, and keep a human teacher present. → Course 2 module 5. |

Each course's `sources.md` cites these, and the course text paraphrases them (no long quotes).

## 5. Functional requirements

| ID | Requirement |
|---|---|
| PD-1 | **Teacher courses** area for signed-in teachers, coaches and adult learners: course list, progress, continue where I left off. |
| PD-2 | **Course format:** a course is a folder of modules; each module is a short lesson page (Markdown, our lesson format with a teacher audience) with a few check questions. Words through i18n; offline like lessons. |
| PD-3 | **Practice task:** a reflection (text, up to 300 words), with a warning not to include learner names or photos. Stored with the teacher's record; reviewed only if a check flags it. |
| PD-4 | **Final check:** questions from a bank, 70% to pass, retries allowed, marked on the device and recorded when online. |
| PD-5 | **Feedback form** after each module and at the end (content, method, pace, usefulness; 1–5 plus one optional comment). Anonymous in reports. |
| PD-6 | **Hours recorded:** time on modules estimated from progress (not tracked by the second), for the course's notional hours. |
| PD-7 | **Certificate** from the certificate service (Course 1: **one per phase pathway completed**, §4.1): teacher's name as they enter it for the certificate, course, date, hours, and "SACE-endorsed, PD points N" once endorsed; checkable on `/verify/`. |
| PD-8 | **SACE number:** optional, entered only by teachers who want points, with consent; validated for format; used only for the SACE report. |
| PD-9 | **SACE report:** monthly export of completions with SACE numbers, in the format SACE asks for, downloaded by the provider admin and submitted through SACE's portal. |
| PD-11 | **Pathways and follow-up:** Course 1 asks for the teacher's phase pathway (more than one allowed); every course sends a 30-day follow-up reflection prompt (on the next visit, no messages needed). |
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

- [ ] A teacher completes a course offline and online; progress syncs; the certificate shows on `/verify/`; a teacher completing two Course 1 pathways gets two phase certificates and does the core once (e2e).
- [ ] The final check needs 70%; feedback is required before the certificate (unit, e2e).
- [ ] The SACE number is optional, format-checked, and appears only in the SACE export (unit, database test).
- [ ] The SACE reviewer account sees courses and anonymised counts, nothing else (database test).
- [ ] People checks: SACE requirements confirmed with SACE; both courses reviewed by a practising Coding and Robotics teacher; a pilot group of teachers completes Course 1 before applying.

## 10. Work plan

One PR per step; ⏸ marks a stop for review.

1. **TPD-1: course format and player** (PD-1, PD-2, PD-4, PD-5, PD-6): `content/courses`, Teacher courses area, checks, feedback, offline.
2. **TPD-2: practice tasks, certificates and SACE number** (PD-3, PD-7, PD-8).
3. **TPD-3: Course 1 content** (§4.1): the core and the three phase pathways, `in_review`, with sources and the standards mapping; pathway choice and the 30-day follow-up in the player.
4. **TPD-4: Course 2 content** (§4.2), `in_review`.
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
3. **Find a pilot group** of teachers for Course 1.
4. **Apply** in the window after the pilot.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version: our own SACE-endorsed courses; Course 1 (Coding and Robotics with CAPS) and Course 2 (AI and robotics with CAPS); SACE requirements; platform, back office, reporting; two research sources still to read |
| 0.2 | 2026-11-29 | Owner: Course 1 for Grades R–9 teachers through a shared core and Foundation, Intermediate and Senior pathways; design principles and Course 2 modules updated from all four sources (Malik & Shah 2025; Ameer, Ng & Kewalramani 2026 now read); 30-day follow-up |
| 0.3 | 2026-11-29 | Owner: one certificate per Course 1 phase pathway (core done once); SACE application as three activities, one per phase |
