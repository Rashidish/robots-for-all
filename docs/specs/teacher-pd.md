# Spec: Teacher professional development (SACE-endorsed courses)

> **Version:** 0.14 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved in principle (owner, 2026-11-29: build our own courses; four courses: one per school phase plus AI and robotics)
> Depends on: lesson format and player (ADR-0004), M5 accounts (teachers), the certificate service (`apps/cert`, ADR-0015), the M6 helper rules (CLAUDE.md §8), CAPS reference (`docs/specs/caps-reference.md`, `docs/caps-foundation-codes.md`, `docs/caps-senior-codes.md`), back office (`docs/specs/back-office.md`), impact reporting (teachers' measures).

## 1. Purpose

Most teachers asked to teach Coding and Robotics have never been trained for it. A scoping review of South African Coding and Robotics found **inadequate teacher preparation** and limited infrastructure to be the main barriers to equity (Tshidi & Dewa, *Journal of Education* 96, 2024).

Robots For All will offer its **own free, self-paced, online courses for teachers**, endorsed by **SACE** (the South African Council for Educators), so that finishing a course earns teachers **professional development (PD) points**. Teachers must earn 150 PD points every three years across Type 1 (teacher-initiated), Type 2 (school-initiated) and Type 3 (externally initiated) activities. Our courses are **Type 3**, and the provider reports Type 3 points on the teacher's behalf.

**Owner decisions (2026-11-29)**
1. **Build our own courses** rather than link to outside courses (an outside site isn't zero-rated, and its courses don't follow CAPS or earn SACE points through us).
2. **The owner registers a legal entity** to apply to SACE as the provider. It must not be United Siyafunda NPC.
3. **Courses 1–3:** *Teaching Coding and Robotics with CAPS*, **one course per phase** (Foundation, Intermediate, Senior), each with its own duration, certificate and SACE endorsement, because not all teachers teach all grades (owner, 2026-11-29).
4. **Course 4:** *AI and robotics in the classroom, with CAPS*, aligned with the research the owner supplied (§4.3).

**Assumption challenged: free courses still need a business.** Endorsement makes us report points, accept SACE's checks and keep records. That is ongoing work. It's worth it: PD points are the strongest reason a busy teacher finishes a course, and every trained teacher brings a class to the platform. Later, schools or districts may fund facilitated versions (§11); the self-paced course stays free.

## 2. SACE requirements (from SACE's published forms, 2026)

| Requirement | What we do |
|---|---|
| **Provider approval.** A provider is either Category A (accredited by a Quality Council, automatic approval) or Category B (not accredited; must meet SACE's criteria). | Apply as **Category B** with Provider Application Form A, once the entity is registered. |
| **Activity endorsement**, one application per course. Forms differ for **2 hours to 5 days** and for **6 days and longer**. Each application is evaluated by three evaluators. | Each course is sized at **10–15 hours** (the 2-hours-to-5-days form). **Four activities, one per course** (about 10, 12, 14 and 10 hours); ask SACE whether a shared module completed in an earlier course (shown in the training record with its course and date) counts towards a later course's points. |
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

## 4. The four courses

### 4.0 Design principles (from the research in §4.3)
- **Scaffolded, not self-guided.** Every module gives a worked example, then a guided try, then the teacher's own try. A review found scaffolded robotics training raised teachers' confidence significantly more than self-guided training (Ameer, Ng & Kewalramani, 2026).
- **Practice in a real class.** Each course ends with a lesson taught to the teacher's own class and a reflection, because teachers need structured chances to practise AI and robotics teaching, not only read about it (same review).
- **Sustained, not one-off.** South African professional development for this subject is often short and disconnected from schools, and teachers in remote schools feel isolated (Tshidi & Dewa, 2024). So each course has a **30-day follow-up** (a second short reflection after more teaching) and, later, a moderated teacher circle (§10).
- **Built for schools with no computer lab.** Nearly 16,000 schools reportedly have no dedicated computer lab (Tshidi & Dewa, 2024). Every activity works unplugged, with cardboard, or on one phone for a class.
- **Pedagogy first, then tools.** Training covers how to teach with a tool, not only how the tool works (Tshidi & Dewa, 2024).
- **Linked to the curriculum.** Every module names the CAPS codes it serves, as reviews recommend aligning AI and robotics resources with curriculum guidelines (Ameer et al., 2026).

### 4.1 Courses 1–3: Teaching Coding and Robotics with CAPS, one course per phase

**Owner decision (2026-11-29):** to keep it simple, each school phase is **a course of its own**, with its own duration, certificate and SACE endorsement. With the AI course, that makes **four courses**:

| # | Course | For teachers of | Duration | Modules |
|---|---|---|---|---|
| 1 | **Teaching Coding and Robotics with CAPS: Foundation Phase** | Grades R–3 | **about 10 hours** | 7 |
| 2 | **Teaching Coding and Robotics with CAPS: Intermediate Phase** | Grades 4–6 | **about 12 hours** | 8 |
| 3 | **Teaching Coding and Robotics with CAPS: Senior Phase** | Grades 7–9 | **about 14 hours** | 9 |
| 4 | **AI and robotics in the classroom, with CAPS** (§4.2) | Grades 4–9 (R–3 welcome) | **about 10 hours** | 7 |

Durations follow the CAPS content of each phase: the Senior Phase adds radio, electronics and digital concepts, and the Foundation Phase has no written blocks or hardware. All four fit SACE's 2-hours-to-5-days activity form.

A teacher takes only the course for the phase they teach. A teacher who teaches across phases takes a second course. The modules several courses share (marked **shared**) are written once and reused.

**Training record (owner decision, 2026-11-29).** Every module a teacher passes is kept in their **training record**: module, the course it was passed in, and the date. When the teacher starts another course that contains the same module, it shows as **"Already completed in <course> on <date>"** and the teacher moves straight on to the next module. A **Repeat module** button lets them work through it again at any time (a teacher may have forgotten it); repeating never removes the earlier completion, and a new pass is added to the record. The teacher sees the whole record on their Teacher courses page, and it travels with each certificate as evidence of the hours behind it.

**Course 1: Foundation Phase (Grades R–3), about 10 hours**

| Module | What teachers learn and do |
|---|---|
| 1. The CAPS subject in Grades R–3 (**shared**, Foundation examples) | Coding, robotics and digital concepts; codes C.1–C.7, R.1–R.7, D.1–D.10 at Foundation level, with the grades where some don't apply; time and term plans. |
| 2. Computational thinking, unplugged (**shared**) | Algorithms, patterns, sequencing and debugging with arrow cards, floor grids and games. |
| 3. Picture coding and the Junior missions | Arrows, turns and repeats; the Junior tab; mission sets by grade and term. |
| 4. Floor robots, stories and robot parts | Story missions, Junior stories, what a robot is and its parts (R.1–R.3) for young children. |
| 5. Teaching with no lab (**shared**, Foundation examples) | One phone or projector for the class, printed mission sheets, offline use, groups. |
| 6. Observing and recording learning (**shared**, Foundation examples) | Watching and noting "seen / not yet" without written work; the teacher observation checklist. |
| 7. Inclusive, multilingual teaching (**shared**) | Reading-free activities, home languages, learners with disabilities. |
| Practice task | Teach one Junior mission set; reflect; 30-day follow-up. |
| Final check | 12 questions; 70% to pass. |

**Course 2: Intermediate Phase (Grades 4–6), about 12 hours**

| Module | What teachers learn and do |
|---|---|
| 1. The CAPS subject in Grades 4–6 (**shared**, Intermediate examples) | Codes and levels for Grades 4–6, time split, term plans. |
| 2. Computational thinking, unplugged (**shared**) | As in Course 1, with Grade 4–6 problems. |
| 3. Cardboard mechanisms with free materials | The Machines library, building and testing, safety (knives, glue guns), class kit lists. |
| 4. Microcontroller basics and block coding | What a microcontroller is; the editor and the on-screen micro:bit; PRIMM. |
| 5. The virtual robot | The 2D simulator, courses, seasons and debugging a robot's program. |
| 6. Teaching with no lab (**shared**, Intermediate examples) | One phone for a class, projector mode, printed handbooks, offline use. |
| 7. Assessing Coding and Robotics (**shared**, Intermediate examples) | "I can" items, answer sheets, rubrics for builds and code, CAPS assessment. |
| 8. Inclusive, multilingual teaching (**shared**) | As in Course 1. |
| Practice task | Teach one Phase 1 or Phase 2 lesson; reflect; 30-day follow-up. |
| Final check | 15 questions; 70% to pass. |

**Course 3: Senior Phase (Grades 7–9), about 14 hours**

| Module | What teachers learn and do |
|---|---|
| 1. The CAPS subject in Grades 7–9 (**shared**, Senior examples) | The gazetted Senior Phase codes and levels (intermediate, competent, proficient), time split, term plans. |
| 2. Computational thinking, unplugged (**shared**) | As in Course 1, with Grade 7–9 problems (patterns and generalising, C.6–C.7). |
| 3. The micro:bit in depth | Sensors, variables, lists, the Grade 7–9 blocks (CAPS Table 2-8); Microcontroller basics for teachers new to it. |
| 4. Radio and two micro:bits | Sending and receiving, groups, the rhino collar project, two micro:bits on screen. |
| 5. Electronics safely | Crocodile clips, breakout boards, motor drivers, sensors and parts per grade (CAPS Table 2-9), battery safety, never mains. |
| 6. Design thinking projects | Empathise, define, ideate, prototype, test (R.5); running a project over a term. |
| 7. Digital concepts | Networks, the Internet of Things, digital citizenship and security (D.1–D.6). |
| 8. Assessing Coding and Robotics (**shared**, Senior examples) | Rubrics for projects and code, CAPS assessment. |
| 9. Teaching with no lab, inclusively (**shared**, Senior examples) | One phone for a group, offline use, home languages, learners with disabilities. |
| Practice task | Teach one Grade 7–9 lesson (for example the radio rhino collar); reflect; 30-day follow-up. |
| Final check | 15 questions; 70% to pass. |

### 4.2 Course 4: AI and robotics in the classroom, with CAPS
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
| OECD (2025), *What should teachers teach and students learn in a future of powerful AI?* (Education Spotlights no. 20) | Curricula must rethink which competencies gain or lose importance as AI grows, and how learning experiences change. → Course 4 module 3. *(Read from the OECD summary; the PDF couldn't be opened.)* |
| Tshidi, M. & Dewa, A. (2024), *The promise and peril of Coding & Robotics education in South Africa: a scoping review of teacher preparation and GenAI's potential for delivering equity*, Journal of Education 96, 140–164 | Teachers lack subject expertise; PD is short, unsustained and isolating; many schools have no lab. GenAI can personalise teacher learning, generate exercises and give feedback, but can widen gaps, be wrong or biased, and weaken thinking if over-used. Recommends pedagogy-focused AI training, sustained learning communities, redesigned assessment and ethical guidelines. → §4.0, the shared "Teaching with no lab" module in Courses 1–3, Course 4 modules 4 and 6. |
| Ameer, B., Ng, A. & Kewalramani, S. (2026), *Preservice teachers' perceptions of AI and robotics-based practices in contemporary STEM teaching: a scoping review*, Education Sciences 16(7), 1008 | Teachers are positive but have little experience; AI use is basic; scaffolded robotics training beats self-guided; align resources with curriculum; give structured practice; teach human–AI partnership and how to spot biased AI output. → §4.0, Course 4 modules 5 and 7. |
| Malik, M. A. & Shah, R. (2025), *AI teachers (AI-based robots as teachers): history, potential, concerns and recommendations*, Frontiers in Education 10 | Many teachers are wary of AI teaching robots (job security, change); infrastructure and expertise are hurdles in developing countries; use AI mainly for blended learning or as a co-teacher, and keep a human teacher present. → Course 4 module 5. |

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
| PD-7 | **Certificate** from the certificate service, one per course: teacher's name as they enter it for the certificate, course, date, hours, and "SACE-endorsed, PD points N" once endorsed; checkable on `/verify/`. |
| PD-8 | **SACE number:** optional, entered only by teachers who want points, with consent; validated for format; used only for the SACE report. |
| PD-9 | **SACE report:** monthly export of completions with SACE numbers, in the format SACE asks for, downloaded by the provider admin and submitted through SACE's portal. |
| PD-11 | **Shared modules and follow-up:** a shared module already passed shows "Already completed in <course> on <date>" and the teacher moves to the next module; **Repeat module** is always offered; every course asks for a 30-day follow-up reflection on the teacher's next visit (no messages needed). |
| PD-12 | **Training record:** every module passed is recorded with its course and date (one row per pass; repeats add rows, never replace them); the teacher can view and download it; the provider admin uses it as SACE evidence. |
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
- **AI:** Course 4 teaches the platform's own AI rules; nothing in the courses sends teacher data to AI.
- **Threat notes:** the SACE number is a personal identifier, so it's encrypted at rest and only the PD manager or owner can export it. Exports and reviewer sign-ins go in the audit log.

## 9. Acceptance criteria

- [ ] A teacher completes a course offline and online; progress syncs; the certificate shows on `/verify/`; in a second course a shared module already passed shows "Already completed in <course> on <date>" and moves the teacher on, Repeat module works and keeps both passes in the training record, and the second course gets its own certificate (e2e).
- [ ] The final check needs 70%; feedback is required before the certificate (unit, e2e).
- [ ] The SACE number is optional, format-checked, and appears only in the SACE export (unit, database test).
- [ ] The SACE reviewer account sees courses and anonymised counts, nothing else (database test).
- [ ] People checks: SACE requirements confirmed with SACE; each course reviewed by a practising Coding and Robotics teacher of that phase; a pilot group of teachers completes each phase course before applying.

## 10. Work plan

One PR per step; ⏸ marks a stop for review.

1. **TPD-1: course format and player** (PD-1, PD-2, PD-4, PD-5, PD-6): `content/courses`, Teacher courses area, checks, feedback, offline.
   - *Built (2026-12-03, migration 0043):* `content/courses/<id>/course.json` (title, purpose, outcomes, phase, grades, hours, module list, final check size, review status), `questions.json` (the final-check bank) and `sources.md`. Each module is written once in `content/courses/modules/<id>/index.md` (title, minutes, CAPS codes, Professional Teaching Standards, outcomes, 2–5 checks) with three sections: Example, Try together, Your turn (§4.0). A course lists modules by id, so shared modules need no copies. Pages: `/courses/` (in the footer), a course page (purpose, outcomes, modules with this phone's ticks, hours done, Continue), a module page (body, then its check), and `/courses/<id>/final/` (questions picked from the bank on each try). Checks are marked on the phone, 70% to pass, with unlimited retries; a pass asks for the feedback form (four 1–5 ratings and an optional comment, with a no-learner-names warning). The pages are readable by anyone and open offline once visited. Progress is kept on the phone. For a signed-in adult, each pass, final check and feedback is also queued and sent (`record_module_pass` adds a row per pass, never replacing one, ready for the training record; `record_final_check`; `give_course_feedback`), and adults read only their own rows. Hours done are the passed modules' minutes (PD-6). Content: a draft Foundation course with its first two shared modules and a 6-question bank (TPD-3 writes the rest). People check B97.
2. **TPD-2: practice tasks, certificates and SACE number** (PD-3, PD-7, PD-8).
   - *Built (2026-12-03, migration 0044):* the course page ends with the **practice task** (`practice` in `course.json`: what to teach) and a reflection box (up to 300 words, counted as you type, with the no-learner-names warning); it is marked done on the phone and, signed in, sent like every other step (`give_reflection`). Reflections that may hold contact details, ID numbers or links are flagged; only those are read by a person (TPD-5). **Your certificate** lists what is still needed (every module passed, in any course; the final check passed; the end-of-course feedback; the practice reflection). Signed in, with everything done, the teacher types the name to print and gets a PDF from the certificate service (`POST /cert/course`); the database gives one code per teacher and course (`course_certificate_code`), the same on every printing, and the name is never stored. `/verify/` shows the course and date for a course code. The certificate prints the notional hours and, while `endorsement` in `course.json` covers the date, "SACE-endorsed, PD points N". **SACE number:** optional, digits only (format to confirm with SACE), saved with a consent box through `POST /cert/sace`, locked with the name key and bound to the account (ADR-0015), never shown again; the teacher can remove it; saves and removals are audited. The site publishes `/courses.json` for the certificate service. People check B98.
3. **TPD-3: Courses 1–3 content** (§4.1): the shared modules first, then the Foundation, Intermediate and Senior courses, `in_review`, with sources and the standards mapping; the training record, "Already completed" with Repeat module, and the 30-day follow-up in the player.
   - *Built, the player part (2026-12-03):* every module pass on the phone is a new row in the **training record** (`rfa-course-record`, with the id sent to the account), never replacing one. A module passed in another course counts in this course (progress, Continue, hours, the certificate's list) and shows **"Already completed in <course> on <date>"** on the course page; on the module page the same line comes with **Go to the next module** and **Repeat module**, and a repeat adds a new pass. `/courses/` shows **Your training record** (date, module, course, newest first), joined with the account's rows when signed in (other phones too), and downloads it as a CSV file. **30-day follow-up:** 30 days after the practice reflection, the course page asks for a second reflection (the same 300-word box; sent as `follow_up`). People check B99.
   - *Built, the content (2026-12-03, all `in_review`, AI-drafted):* Courses 1–3 (`crr-foundation`, `crr-intermediate`, `crr-senior`) with 18 modules written once in `content/courses/modules/`. Shared across courses: `ct-unplugged` (all three, with a paragraph of Grade 4–9 problems), `teaching-no-lab` (all three; it covers groups and inclusion, so it is also Course 3's module 9, "Teaching with no lab, inclusively"), `inclusive-multilingual` (Courses 1 and 2) and `assessing-coding-robotics` (Courses 2 and 3). Each phase has its own CAPS module (`caps-subject-foundation`, `-intermediate`, `-senior`), because the codes and levels differ, so passing one doesn't skip another. Final checks: 12 questions from a bank of 16 (Foundation), 15 from 18 (Intermediate and Senior). Each course has `practice` and `sources.md`. The modules' minutes add up to 8.5, 10.75 and 13.5 hours, with the practice task and final check making up the course hours. The Professional Teaching Standards numbers on each module are a first mapping for the reviewer. People check B100.
4. **TPD-4: Course 4 content** (§4.2), `in_review`.
   - *Built (2026-12-03, AI-drafted, `in_review`):* `ai-robotics`, for Grades 4–9 (Grade R–3 teachers welcome), 10 hours: seven modules (`ai-what-it-is`, `ai-robots-world`, `ai-learners-need`, `ai-teachers-helper`, `ai-who-does-what`, `ai-integrity-assessment`, `ai-teaching-with-robots`; 8.5 hours), each paraphrasing the §4.3 source named in its row, with CAPS R.1, R.2 and R.4 where they apply. Module 4 follows the helper's own rules: only code, never a learner's name or details; "AI can be wrong"; battery power only; what to do offline. The final check asks 15 questions from a bank of 18; the practice task is to plan and teach one AI activity. People check B101.
5. **TPD-5: back office** (§7): Courses review, Endorsement, Reports, SACE export, reviewer account.
   - *Built, part a (2026-12-03, migration 0045):* **Content → Courses** in the back office lists every course and every module (with the courses that use it). Each is reviewed like a Machines topic, with its own checklist and no build test. The course checklist: outcomes, standards mapping, CAPS accuracy, sources and copyright, safety, plain language, final-check bank, practice task, modules reviewed, read every page. The module checklist is the same, with its checks instead of the last three. Approving publishes it through a pull request that changes only the status lines. New role **PD manager** (owners too) for **Course reports**: for any days, per course and per module, people who passed, passes (repeats included), final check takers, passes and pass rate, certificates issued, and feedback averages, as a page or CSV. Counts only, never names; any number from fewer people than the reports' minimum group size (at least 10) is hidden. Feedback comments show only from at least that many, leaving out any that may hold contact details. **Flagged reflections**: the PD manager reads only flagged ones, never who wrote them, and marks each **Fine** or **Remove the words** (it still counts as done); both are audited. People check B102.
   - *Built, part b (2026-12-03, migration 0046):* **Courses → SACE endorsement** keeps each course's SACE status (not applied, applied, endorsed with PD points, dates and SACE's reference, lapsed), shows **Renewal due** from 90 days before the end, and links to the printable **activity profile** (purpose, target group, notional hours, outcomes, modules with their CAPS codes and Professional Teaching Standards, a count per standard, assessment, certificate, sources). Every change is audited. Certificates still read the endorsement from `course.json`; when the two differ, the PD manager proposes the change as a pull request that a person checks and merges on GitHub. **Courses → SACE report** (PD-9): the PD manager picks the days (up to three months) and downloads a CSV through the certificate service (`POST /cert/sace-export`), which opens the SACE numbers with the name key. Only completions (course certificates) on days the course was endorsed are included. The database checks the role and audits each export with the number of rows, never the numbers. The columns (SACE number, activity, SACE reference, PD points, date completed) are provisional until SACE confirms its format (B98). **SACE reviewer** (PD-10): a read-only back-office role that sees the courses, activity profiles, endorsement status and course reports (counts and averages), never comments, reflections or SACE numbers; its sign-ins are audited like every back-office sign-in. People check B103.
6. ⏸ **Owner review** of the four courses, then a pilot with teachers.
7. **SACE application** (owner, §12): Provider Form A and four activity forms, in the next window.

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
- **Course content dates quickly (AI).** Mitigation: yearly review of Course 4; sources dated.
- **Reporting burden.** Mitigation: the monthly export does the work.

## 12. Owner actions

1. **Register the legal entity** that will be the SACE provider (not United Siyafunda NPC).
2. **Confirm with SACE** (provider@sace.org.za): the current forms, the 2027 windows, any fee, and the report format.
3. **Find a pilot group** of teachers for each phase course (Foundation, Intermediate, Senior).
4. **Apply** in the window after the pilot.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version: our own SACE-endorsed courses; Course 1 (Coding and Robotics with CAPS) and Course 2 (AI and robotics with CAPS); SACE requirements; platform, back office, reporting; two research sources still to read |
| 0.2 | 2026-11-29 | Owner: Course 1 for Grades R–9 teachers through a shared core and Foundation, Intermediate and Senior pathways; design principles and Course 2 modules updated from all four sources (Malik & Shah 2025; Ameer, Ng & Kewalramani 2026 now read); 30-day follow-up |
| 0.3 | 2026-11-29 | Owner: one certificate per Course 1 phase pathway (core done once); SACE application as three activities, one per phase |
| 0.4 | 2026-11-29 | Owner: each phase is its own course with its own duration (Foundation ~10 h, Intermediate ~12 h, Senior ~14 h), so four courses with the AI course; shared modules written once and skippable when already passed |
| 0.5 | 2026-11-29 | Owner: training record of every module passed (course and date); shared modules show "Already completed in <course> on <date>" and move the teacher on, with a Repeat module option (PD-11, PD-12) |
| 0.6 | 2026-12-03 | TPD-1 built: build note under §10 step 1 (modules written once in `content/courses/modules`) |
| 0.7 | 2026-12-03 | TPD-2 built: build note under §10 step 2; `practice` and `endorsement` in `course.json` |
| 0.8 | 2026-12-03 | TPD-3 player part built: training record, Already completed with Repeat module, 30-day follow-up |
| 0.9 | 2026-12-03 | TPD-3 content built: Courses 1–3, 18 modules, `in_review` |
| 0.10 | 2026-12-03 | TPD-4 built: Course 4, seven modules, `in_review` |
| 0.11 | 2026-12-03 | TPD-5a built: Courses review, PD manager role, course reports, flagged reflections |
| 0.12 | 2026-12-03 | TPD-5b built: SACE endorsement and activity profile, the SACE report, the SACE reviewer role |
| 0.14 | 2026-12-24 | Modules MOD-g4r built: SACE PD points are a sub-switch of teacher courses (`teacher_courses.sace_points`, site switch `sace_points`, on; migration 0429), read for the platform; off, the course page takes no new SACE number (the database refuses one) and the monthly SACE export gives no rows; saved numbers stay and can be removed |
| 0.13 | 2026-12-24 | Modules MOD-g4m built: course certificates are a sub-switch of teacher courses (`teacher_courses.certificates`, site switch `course_certificates`, on; migration 0423), read for the platform; off, the course page says so and the database makes no new certificate code; codes already given still check on `/verify/` |
