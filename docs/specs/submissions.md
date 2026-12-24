# Spec: Submission kit (one way to hand in work)

> **Version:** 0.33 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved (v0.3 approved for build 2026-11-23; v0.4 changes approved 2026-11-30)
> Used by: lessons (informal), assignments (formal tasks, `docs/specs/assessment.md`), remote build challenges (`docs/specs/competitions.md`), and later **community contributors** (the open project library, its own spec).
> Depends on: M3 code editor (program files), M4 simulator, M5 accounts, learner sign-in, per-learner outboxes (ADR-0014) and answer-sheet records (`docs/specs/M5-teach.md`), the AI helper service (ADR-0018), CLAUDE.md §2 and §7.
> v0.4 brings the spec into the repo and fits it to what was built after 23 Nov (owner decisions, 2026-11-30): **learners are identified the M5 way**, with a printed Learner ID added (assessment spec §4.6); **photos first, video later** (video becomes its own step, S6); the kit and formal assessment are **queued together**; files live in object storage on our own domain.

---

## 1. Purpose and decision

**Owner decision (2026-11-23):** assignments and lessons are handed in with **the same functionality as a contributor**: upload code where applicable, and photos of the completed project where applicable.

This spec defines the **shared submission kit**. A later community-library spec adds the public gallery, likes and remixing on top of it.

**Why one kit:** learners learn one way to hand in work; we build, test, secure and moderate **one** upload pipeline instead of four; good work moves from "done in class" to "shared with the community" in one tap.

**Paper always works.** Every context that uses the kit also accepts paper: an answer sheet recorded by its sheet code (M5 step 5b), a written script, or the teacher ticking "built and working" in Collect mode.

---

## 2. Where the kit is used

| Context | Who submits | Who sees it | Moderation | Result |
|---|---|---|---|---|
| **Lesson** (informal) | Learner, team, or a teacher or coach for them | Learner, the class's teachers and coaches, parent | AI checks (S4); appeals to a person | Progress, "I can" checks, badges |
| **Assignment** (formal task) | Learner, or the teacher for them | Teacher, DH, scoped moderators (Learner ID only) | Teacher marks; AI first moderator if the school opted in; **a person is the final moderator** | Formal mark (assessment spec) |
| **Remote build challenge** | Learner or team | Judges; the public gallery only after a person reviews it | AI scores; a person confirms the top 3, entries within 5% of a cut-off, and low-confidence results | Scores, places, badges |
| **Contributor share** (later) | Learner (parent approval if under 18), teacher, coach, adult maker | **The public**, after moderation | Child-safety screen + **review by a person before anything is public** | Project in the open library |

The **context** decides the rules. **The screens and evidence types are the same everywhere.**

---

## 3. Evidence types

Each lesson, task, challenge or library category declares which evidence it needs (**required / optional / off**) and how much. The declaration is shown to the learner **before** they start; for formal tasks it is part of the learner brief (NPA 4(1)). Lessons declare it in front matter (`evidence:`, §9).

### 3.1 Code
- **From the editor (the main route):** a **Submit** button in the M3 code editor attaches the current program with:
  - the program file (`.rfa.json`, blocks and Python);
  - the **version history** with timestamps (the process as well as the result), kept on the device by the editor from this step on;
  - an **automatic run check** in the M4 simulator: "runs" or "does not run", plus a run log where the task or lesson defines a test (a world and a goal).
- **File upload (fallback):** `.py`, `.rfa.json` or micro:bit `.hex`, whichever the context allows. Maximum 200 KB. Never executed on the server; only in the sandboxed simulator in the browser.
- **Name check before submitting:** the app suggests removing names or identifiers found in code comments.

### 3.2 Photos of the completed project
- **1–5 photos**, number set by the context, with **guided shots** from the lesson (for example "whole robot", "close-up of the mechanism", "wiring").
- Compressed on the device to about **150 KB each** (long edge 1280 px, WebP or JPEG); data estimate shown before upload.
- **Safe by default:**
  - location and all other EXIF data removed on the device;
  - the camera screen reminds learners: "Photograph the robot, not people";
  - **an on-device face check** with a small open-source detector, loaded only when the camera opens and cached. A photo with a face is blurred on the device before it is kept. Budget: the detector and its runtime under **1 MB compressed**, measured in the PR; if no detector fits, the step stops and proposes an alternative (the owner decides);
  - a photo is never sent to AI or shown outside the class until it has passed the face check;
  - **uniforms and school badges are allowed** (owner, 2026-12-05): only faces are blurred, so nobody has to check clothing;
  - **the face blur switch** (owner, 2026-12-05): blurring is automatic and needs no teacher or admin work. A platform admin can switch it **off** in the back office (Site settings) only by typing a justification; the switch, who changed it, when and the justification go in the audit log. While it is off, photos keep faces. Switching it off before the lawyer signs off the photo wording (lawyer review, submission photos) is refused with that reason shown. Switching it back on needs no justification and applies to new photos only.
- **As built (SUB-1c1, 2026-12-05):** the detector is MediaPipe's **BlazeFace back-camera model** (Apache-2.0, 256 × 256) run with **TensorFlow.js 4.22** (Apache-2.0) in WebAssembly, plain JavaScript where WebAssembly can't run; everything is served from our domain (`/models/`), downloaded only when a learner adds the first photo (about **615 KB compressed**, budget 1 MB, measured in CI) and kept by the service worker for offline use. The photo is scanned whole and in overlapping half-size squares; anything scoring 0.5 or more counts as a face (unsure means blur), and the head around it is pixelated in large blocks that can't be undone. Each photo records `face_check` (`passed`, `blurred`; `off` only when the switch is off, SUB-1c2), its shot and whether it came from the camera or the gallery; photos are files 9–13 of a submission. Tried on real photos: no false positives, faces found down to about 1/30 of the photo's width; **very small faces in the background can be missed**, which is why the reminder stays and people check it on real phones (test plan B134). If the detector can't load (offline on first use), the photo is refused ("The face check needs the internet the first time"), never kept unchecked.
- **As built (SUB-1c2, 2026-12-05):** the switch is the back office's *Photo face blur* page (owners and super admins; migration 0076). The owner first records the lawyer's sign-off (what was signed off and when); until then *switch off* is refused by the database. Off needs a justification of at least 20 characters; both changes and the sign-off go in the audit log. The hand-in screen asks the database each time it opens and treats anything but an explicit "off" (including being offline) as on; while off, the face check isn't downloaded and photos say `face_check: off`. While on, the database refuses any photo marked `off`; a photo taken while off but sent after blurring is back on is dropped from the hand-in, never uploaded. Teachers see each photo as a thumbnail under the hand-in, with its shot, and "Face blur was off" where it was.
- **Camera or gallery:** both allowed for lessons and challenges. **Formal tasks default to the in-app camera**; the teacher can allow the gallery.

### 3.3 Short video (step S6, later)

**Owner decision (2026-11-30): photos first, video later.** The design below is kept, and is built as its own step (S6) once photos are live. Until S6 is built there is no video anywhere. When S6 ships, the owner's 2026-11-23 decision applies: the master switch is **on for testing before launch**, and the launch setting is decided at the launch check.

- **What it is:** up to **15 seconds** of the project working, for builds where movement is the evidence. 480p, about 800 kbps (about 1–1.5 MB); 360p fallback on low-end phones; auto-stop at 15 s, longer clips rejected.
- **Sound:** off by default on every clip; the learner can turn it on, with the reminder "Sound is on. Don't say names."; a teacher can lock sound off per task; the back office can force it off.
- **Wi-Fi only by default**, with a data estimate and a per-clip "use mobile data".
- **Safety, changed in v0.4:** server-side frame-by-frame blurring doesn't fit our Cloudflare setup, so:
  - an on-device face check on sampled frames (about 2 per second); a clip with a face can't be uploaded until it's re-recorded (a teacher can override for a formal task);
  - **video is seen only by the learner, the class's teachers and (formal) the DH and scoped moderators.** It is **never public and never sent to AI** until a safe server-side blur exists (a later decision for the owner, with its own cost estimate);
  - AI checks use the photos instead.
- **Back-office switches** (no code release): platform master switch, per context, optional per region or school group, and "force sound off" at each level. When switched off, the record button disappears at the next settings sync; clips waiting to upload stay on the device for 30 days ("video paused by Robots For All"); uploaded formal clips are never deleted, but **"Hide existing videos"** hides them from everyone except the allowed roles; a context that required video treats it as optional ("Add an extra photo instead"). Every change is audited (who, level, reason, time). A monitoring panel shows storage, data, safety flags and cost per week.
- **Test clips** recorded before launch are labelled "test" and purged before launch unless the owner keeps a consented calibration set.

*Built (SUB-6a, migration 0233):* the `video` legal switch and the parent's own video consent (a new consent control, off by default), both checked by the server; `/files/video` takes WebM or MP4 clips of up to 15 seconds and 2 MB without a location; sound is refused where the platform, a school or the task locks it off; a clip with a face can't be stored, except a teacher's override on formal work; viewing is the learner, the class's teachers and the SMT moderating it, never parents; the platform switch, schools' own switches and sound locks, "hide existing videos", test labels and the purge are owner-only and audited; the monitoring counts are weekly. *Built (SUB-6b1, SUB-6b2a, migration 0234):* the recorder on the phone (480p, 360p on low-end phones, auto-stop at 15 seconds), the face check on two frames a second, the outbox keeping a clip for Wi-Fi unless the learner chose mobile data for it, and *A short video* on the hand-in screens, shown only when `my_video_rules` allows it. *Built (SUB-6b2b, SUB-6b2c, migration 0235):* the parent's *Short videos* control on *Your children*, shown while the `video` switch is on; a formal task can ask for one clip with sound locked off or allowed. *Built (SUB-6c):* the back office's *Video hand-ins* screen: the platform settings, schools' own switches and sound locks, 12 weeks of monitoring with the storage cost, and the test-clip purge, owners only and audited.

### 3.4 Build notes / reflection
- Structured prompts from the lesson or task: *What did you make? How did you test it? What did you improve?*
- Up to 500 characters per prompt; the phone's own voice typing is allowed; names checked before submitting.
- **Junior (Grades R–2):** no typing. Notes are off; the teacher's "seen / not yet" observation (Junior spec) is the record.

### 3.5 Answer-sheet record
The no-device route: a printed answer sheet recorded by its sheet code (M5 step 5b, `/me/`), linked to the submission.

### 3.5b Circuit (electronics lab, EL-d3)
- For lessons with a lab (`evidence.circuit`): the learner chooses the lesson's own lab circuit or one from My circuits. Only the parts and wires go (no names), as a small JSON file stored like a program (a `file` item). The teacher opens it in the electronics lab. Lesson hand-ins only for now; school tasks don't ask for circuits.

### 3.6 Contributor extras (contributor shares only, later)
- Parts list (from `content/parts/catalogue.json`), template files (SVG), safety notes, difficulty, phase and grade.
- **Licences:** **CC BY-SA 4.0** for designs, templates, photos and instructions; **MIT** for code, shown in plain language at sharing time.
- **Public credit:** **nickname + school or club**; the contributor may hide the school or club. **Never a full name for under-18s.** Adults may use their real name if they choose.

---

## 4. User journeys

### 4.1 Learner hands in a lesson or assignment
1. Signs in the M5 way (class code → nickname → picture PIN, or a QR sign-in card).
2. Opens the lesson or task and sees the **evidence checklist** (e.g. *Code ✔ required · Photos 2–3 · Notes required*).
3. Taps **Submit** in the code editor; takes the guided photos; answers the notes prompts.
4. Reviews the summary (thumbnails, "runs ✔", data estimate) and taps **Hand in**. It works offline: the submission waits in that learner's outbox on the phone and is sent with their session when online.
5. Sees the status: *Handed in, on time* or *late*, then *Feedback ready* or *Marked*.

### 4.2 Teacher collects for the class (one-phone classroom)
1. Opens **Collect** for a lesson or task.
2. Picks a learner from the class list (nicknames, or first name + initial with Show names), or scans the QR on the learner's printed **Learner ID** (§9; it identifies, it never signs anyone in).
3. Photographs the build; optionally attaches the program from this phone's editor; ticks "built and working".
4. Taps **Next learner**. **Team builds:** pick or scan each member; each member is credited.
5. Everything queues offline in the teacher's outbox and uploads later.

*As built (SUB-2a, 2026-12-05):* the database side of Collect (migration 0077). `collect_hand_in` takes the class, 1–6 learners of that class (all with both consents) and "built and working"; it records the adult who collected and the class, never a name. Each member sees the hand-in, as do their parents and the class's staff; the next version counts across all members. Files go up under the teacher's own session (source `collect`) and count against the first member's 50 MB. The screen is SUB-2b.

*As built (SUB-2b, 2026-12-05):* `/collect/`, linked from each class on the account page (*Collect work*). The teacher chooses the class and lesson, ticks one learner or a team, or adds them by Learner ID: scanned with the phone's own QR reader where it has one (Chrome on Android), typed otherwise (spaces, dashes and case don't matter; the check character catches typos). Up to 3 photos with the lesson's shot names and the same face check as learners, the program from this phone's editor if one is waiting for that lesson, and *Built and working*. *Save and next learner* keeps it in the teacher's outbox (the same one learners use, under the teacher's id) and sends it with the teacher's session when online. The class list is kept on the phone, so after one visit online the screen works offline; the face check must have been used once online, as for learners.

### 4.3 Sharing with the community (contributor, later)
1. On any **informal** submission the learner taps **Share to the project library**, adds the contributor extras and sees the licence in plain language. Adults can start a share directly.
2. **Under 18:** a parent or guardian approves each project (in the parent's account, or a buttons-only parent message).
3. **The AI judge** reviews it automatically (owner, 2026-12-03; `docs/specs/project-library.md` §4b): published, changes requested or declined.
4. Published under CC BY-SA 4.0 / MIT, credited to the nickname + school or club. The contributor or parent can **withdraw** it at any time.

**Formal assignment evidence cannot be shared publicly** until marks are released **and** the teacher allows sharing for that task.

---

## 5. Lifecycle and rules

`draft (on device)` → `queued` → `handed in` (server timestamp; on time or late) → `in review` → one of:
- *lesson / challenge / contributor:* `feedback given` or `changes requested` (the learner can submit again);
- *assignment:* `marked` → `authenticated` (**evidence locks**, with a stored SHA-256 hash of every item) → `released`.

- **Resubmitting:** allowed until the due date; every version is kept. After the due date, assignments reopen only through the **second-opportunity** workflow (assessment spec FR-M3).
- **Locked evidence** can't be edited or deleted except by the retention job. "Hide existing videos" hides but never deletes locked formal evidence.
- **Late flag:** recorded against the server clock; the teacher decides what it means unless the policy pack sets a rule.

*As built (SUB-3a, 2026-12-05, migration 0084):* a formal hand-in (`hand_in_task`) belongs to an allocation (assessment ASM-4b2) and must match the evidence asked of that learner (the task's, or the teacher's other evidence for them): notes and an answer-sheet code only where asked, required notes and files there, no more files than asked; at upload, only the kinds of file asked for, one program, photos from the camera only (or Collect), and a full quota doesn't stop formal work. *Late* is set by the server clock against the learner's due date. A second hand-in after the due date needs a second opportunity (`reopen_task`: a reason type from illness, family, school, technical or other, and a new due date; only the type is kept, and the audit log keeps neither). The class's teacher authenticates (`lock_hand_in`) once every file is in: the hand-in locks and the SHA-256 over every item (files by their hash, notes and codes by their words) is kept; `hand_in_intact` checks it later. Locked work can't change; a second opportunity after the lock lets the learner hand in a new version. The screens are SUB-3b.

*As built (SUB-3b1, 2026-12-05):* each open task on a class card has *Hand-ins*: every learner it is for with on time, late or not yet, and how many files are in. *Authenticate* locks a hand-in once every file is in; *Second opportunity* takes a reason type and a new date (only the type is kept, and the screen says to keep letters in the school's own file). The learner's School tasks show where their hand-in stands, *checked by your teacher* once authenticated, and a second opportunity. Handing in from the learner's page and Collect for a task are SUB-3b2.

*As built (SUB-3b2, 2026-12-06, migration 0085):* the learner's School tasks have *Hand in this task* for a task that asks for anything on screen. It opens `/school-task/#a=<allocation>`, the same hand-in screen as a lesson's, with what the task asks of that learner: notes, the answer-sheet code, photos from the camera only (no gallery button; the face check as for lessons, §3.3) and the program from the editor draft of the task's lesson (`lesson_id` now comes with `my_formal_tasks`). The learner's page keeps a short copy of each open task on the phone (title, school, due date, evidence, lesson, hand-in status: no brief, no partners), so the screen opens offline; the hand-in waits in the outbox and goes to `hand_in_task`. One the database refuses (the due date has passed, the teacher has checked it) stays on the phone with the reason, is tried again next time (after a second opportunity it goes) and doesn't hold up other hand-ins. The screen says *late* before handing in after the due date, and hides *Hand in* once the work is handed in and the due date has passed, or checked by the teacher, until a second opportunity. Collect for a task (FR-M7) is SUB-3b3.

*As built (modules MOD-g4k, 2026-12-24, migration 0421):* Collect is a sub-switch of the submissions module (`submissions.collect`, site switch `collect`, on). Off for the platform, a kind of organisation, the school or club, or the class, `/collect/` and the class card say so and the database refuses new Collect hand-ins (lesson and school task alike); a hand-in already collected, sent again from the outbox, still answers, and learners still hand in their own work.

*As built (SUB-3b3, 2026-12-06, migration 0086):* with formal assessment on, Collect (§4.2) lists the class's open school tasks above the lessons (*Lesson or school task*). For a task: only the learners it is for (the class list and Learner IDs alike); no more photos than it asks for, from the teacher's camera; the program from this phone only where the task asks for one; *built and working* counts. `collect_task` takes the allocation and 1 to 6 learners it is for, each with a parent's agreement, and checks the files and items against what the task asks (as `hand_in_task`, without the minimums: a teacher may record a paper or a working build). Because Collect works offline in class, *late* is decided by when the teacher recorded it (a clock ahead of the server is refused) against the latest due date in the group. Handing in again after the due date, or over work the teacher authenticated, needs a second opportunity first; a refused one stays on the phone with the reason. `class_formal_tasks` now gives each task's lesson.

---

## 6. Moderation and AI (by context)

| | Child-safety screen | Assessment or quality moderation | Before public |
|---|---|---|---|
| Lesson | AI on photos (after the face check) and text | AI checks (informal) | Never public unless shared |
| Assignment | AI (after the face check) | Teacher marks → AI first moderator (school opt-in B) → **person final** | Not public |
| Remote build challenge | AI | AI scores → **person confirms** top 3, within 5% of a cut-off, low confidence | Gallery only after a person reviews it |
| Contributor share | AI | Quality and safety review **by a person** | **Always reviewed by a person first** |

- All AI calls go through the **helper service** (ADR-0018) and only to providers that pass its checklist (children's work is never sent to a provider that keeps it).
- The AI sees evidence only under a **random ID for each run**, never a name, nickname or Learner ID. Code comments, notes and file names are name-checked first; photos only after the face check, at reduced resolution.
- What the AI checks: **code** (does it run, does it meet the brief, could it be copied); **photos** (does the build match the task, can the mechanism be seen); **notes** (is the reflection relevant).
- Rule-based checks are free and run first: the simulator run check, duplicate photos (image fingerprints), near-identical code.

### 6.1 Owner decision (2026-12-15): AI checks and video go ahead

AI may check, moderate and scan children's work, and video hand-ins are allowed, **under the same rules as shared projects and competitions**:

1. **Provider:** Claude Haiku 5.5 through the helper service, like the helper and the AI judge. Another provider only after it passes the checklist (`apps/helper/providers/README.md`). Nothing is sent until the checklist's rows on training, keeping, place of processing and use with children are filled in.
2. **What is sent:** the work only, under a random ID for each run, after the name check and the face check. Never a name, nickname, Learner ID, school or face.
3. **Consent:** informal AI checks need the parent's own consent to them (wording in `docs/legal/lawyer-review.md` §2.2a); without it, the teacher checks the work and the learner loses nothing. Formal work needs the school's opt-in B, and script scans opt-in C (assessment §5.11).
4. **People decide where it counts:** formal marks are always a person's; in competitions a person confirms the top places, entries close to a cut-off and low-confidence results; any AI check can be appealed to a person.
5. **Going public** keeps the project library's rules: the AI judge's review and, under 18, a parent's approval for each project.
6. **Video** is built as §3.3 says: 15 seconds, sound off by default, face check on the phone, seen only by the learner, the class's teachers and the formal moderators. It is **never public and never sent to AI**; the AI uses the photos. A competition entry's video is seen only by the learner and the people judging it.
7. **Switches:** AI checks, AI first moderation, script scans and video each have their own legal switch, off on the live site until the lawyer signs off. Test clips and test work before launch come from adults only.

---

## 7. Privacy and child safety (POPIA)

- **Photograph the build, not people:** on-device face check and blur (on by default; off only with a recorded justification, §3.2), no EXIF, the camera reminder; uniforms allowed. No video until S6, and then never public or to AI (§3.3).
- **No names in evidence:** name checks on code and notes; public credit by nickname.
- **Who can see what:** the context table in §2, enforced with row-level security; files served only through our storage Worker after the same check.
- **Consent:** school and club use is covered by the parent's consent at enrolment (M5 consent controls) and, for formal mode, the school's data-processing agreement and opt-ins; **public sharing by an under-18 needs a parent's approval for each project**. The enrolment notice mentions that photos of builds may be handed in (wording added to the lawyer review in `docs/test-plan.md`).
- **Retention:** formal evidence follows the assessment retention (at least 5 years, then archived to the school and deleted from our servers); informal evidence is deleted with the account, on request, or by the M5 dormancy rules; public projects stay until withdrawn.
- **Storage** is on our own domain (zero-rating): Cloudflare **R2** behind a small Worker on `/files/`, the only holder of the bucket binding; signed, expiring upload and download links; files never cached publicly.

---

## 8. Functional requirements

- **FR-S1** One submission component used by all contexts.
- **FR-S2** Evidence declaration per lesson, task, challenge or category (types, required/optional/off, counts), shown before work starts.
- **FR-S3** Code from the editor with version history and a simulator run check; file-upload fallback.
- **FR-S4** Guided photo capture: about 150 KB each, EXIF removed, on-device face check and blur, data estimate; camera-only option for formal tasks.
- **FR-S5** *(step S6)* 15-second video with sound off by default, the safety rules of §3.3 and the back-office switches; teacher-only viewing; never public or to AI.
- **FR-S6** Structured notes with a character limit and name checks; off for Junior.
- **FR-S7** Answer-sheet code as an evidence type.
- **FR-S8** Teacher Collect mode: pick or scan → capture → next; team crediting; offline.
- **FR-S9** Lifecycle with on-time/late flags, resubmission versions, locking and hashing on authentication, second-opportunity reopening.
- **FR-S10** *(later)* Share to the project library: extras, CC BY-SA 4.0 / MIT, nickname + school or club credit, parent approval for under-18s, review by a person, withdraw at any time; formal evidence only after release and with teacher permission.
- **FR-S11** Moderation routing by context (§6).
- **FR-S12** Per-learner storage quota of **50 MB**: usage shown to the learner, parent and teacher; warning at 80%; at 100% new uploads are blocked except formal assignments, which go through and are flagged to the back office. Thumbnails; de-duplication by hash.
- **FR-S13** All text through i18n; usable at 360 px; WCAG 2.2 AA; every photo gets a short description ("What does the photo show?"), prefilled from the guided shot name.
- **FR-S14** *(new)* Teachers see a class's submissions in the class's progress view (who handed in, on time or late, thumbnails), and can give feedback with buttons plus an optional short comment.
- **FR-S15** *(new)* Submission counts flow into impact reporting as counts only (handed in, on time, by phase and grade), with the minimum group size of 10.

---

## 9. Technical architecture

- **Tables** (Supabase, migrations in `packages/db`):
  - `submission`: id, context, context_ref, learner_ids[], submitted_by (learner or staff account), status, version, due_at, late, evidence_hash, locked_at;
  - `submission_item`: type (code / photo / video / notes / answer_sheet / file), object_key, bytes, duration_s, has_audio, sha256, face_check, captured_at, source (camera / gallery / editor / upload / collect), hidden_at, is_test;
  - `evidence_requirement` (formal tasks; lessons keep theirs in front matter), including `video_sound_locked_off`;
  - `submission_feedback`;
  - `learner_quota`: used_bytes, limit_bytes = 50 MB;
  - video switches as **site settings** (`content/site`, the existing settings checks) plus per-scope rows for region and school group;
  - later: `share_request`, `library_project`.
- **Lesson front matter:** `evidence:` (optional), e.g. `{ code: required, photos: { min: 1, max: 3, shots: [whole, mechanism] }, notes: optional }`; translated shot names in lesson translations; Zod-checked.
- **Learner ID:** the printed ID from the assessment spec §4.6 (`RFA-XXXX-XXXX-C`), added to every learner profile; the Collect QR carries only it.
- **Files:** a new Worker on **`/files/`** (`apps/files`), the only holder of the R2 binding: issues signed upload links after checking the caller's session and the context, checks type, size and quota, stores, serves thumbnails, and runs the retention job. **ADR-0023** records R2 on our own domain, the Worker and the costs.
- **Package** `/packages/submit`: capture, compression, EXIF removal, the face check (detector loaded only when the camera opens), name checks, the outbox (reusing ADR-0014's per-learner outbox), the submit screen.
- **Performance:** the submit screen under **60 KB** compressed before the camera opens; the face detector loads only for photos and is cached for offline use.

---

## 10. Roadmap

Queued together with the assessment steps (owner, 2026-11-30); the exact order is in `docs/next.md`.

| Step | Scope |
|---|---|
| **S1** | Core kit: evidence in lesson front matter, Submit from the editor (version history, run check), photos (face check, EXIF, 150 KB), notes, answer-sheet code; outbox; `/files/` Worker and R2 (ADR-0023); quota; lesson context; teacher's class view and feedback (FR-S14); counts to impact reporting |
| **S2** | Teacher Collect mode; team crediting; the Learner ID QR |
| **S3** | Assignment context: evidence requirements in the learner brief, camera-only, locking and hashing, late flags, second-opportunity reopening |
| **S4** | AI checks (code, photos, notes) through the helper service; informal "AI checked"; appeals; the remote build challenge context for competitions |
| **S5** | *(later, with the project library spec)* Contributor share and the open library |
| **S6** | Video (§3.3): capture, on-device face check, teacher-only viewing, switches (on for testing), monitoring; **launch check** before public launch: the owner decides the master switch setting and test clips are purged |

## 11. Acceptance criteria

- The same submit screen works for a lesson, an assignment and a remote build challenge.
- A learner hands in code from the editor offline; it shows "runs ✔" and the version history and uploads when online.
- Photos arrive at ≤ 200 KB each with no EXIF data; a test photo with a face arrives blurred; a photo that hasn't passed the face check is never sent to AI.
- Before S6 there is no video option anywhere. After S6: recording stops at 15 s; a clip is ≤ 2 MB; every clip starts with sound off; a clip with a face can't be uploaded without re-recording or a teacher override; no video is ever public or sent to AI; the switches behave as §3.3 says, and every change is audited.
- A teacher collects 30 learners' builds on one phone offline in Collect mode; team members are each credited.
- An authenticated assignment can't be edited; its hash matches; resubmitting after the due date needs the second-opportunity workflow.
- Quota: the warning shows at 40 MB; uploads are blocked at 50 MB, except formal assignments, which go through and are flagged.
- Formal evidence can't be shared publicly before marks are released and the teacher allows it.
- No AI request contains a name, nickname or Learner ID (automated payload check).
- A file can be fetched only by someone allowed to see it (row-level security and the Worker check), never from a public URL.

## 12. Decisions

**Settled 2026-11-23:** CC BY-SA 4.0 + MIT; 15-second video with back-office switches; 50 MB quota; nickname + school or club credit; video master switch on for pre-launch testing; video sound off by default with a learner toggle.

**Settled 2026-11-30 (owner):**
1. **Identity the M5 way**, with a printed Learner ID (assessment spec §4.6).
2. **Photos first, video later:** video becomes step S6; until a safe server-side blur exists, video is teacher-only and never public or sent to AI.
3. **Kit and formal assessment queued together.**

**Settled 2026-12-05 (owner):**
1. **Photos of children are allowed**; faces are blurred automatically on the device, so nothing needs reviewing by hand.
2. **Uniforms and school badges are allowed.**
3. **Face blur switch** in the back office, on by default; switching it off needs a typed justification (audited) and the lawyer's sign-off on the photo wording.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-23 | First draft: one submission kit (code upload, photos of completed projects, notes, answer-sheet code) shared by lessons, assignments, challenges and contributor shares |
| 0.2 | 2026-11-23 | CC BY-SA 4.0 + MIT licences; 50 MB quota; nickname + school or club credit; 15-second video in the first release with back-office switches, safety pipeline and monitoring |
| 0.3 | 2026-11-23 | Owner decisions: video master switch on for pre-launch testing; sound off by default with a learner toggle; approved for build |
| 0.4 | 2026-11-30 | Brought into the repo and fitted to what was built: M5 sign-in and outboxes, printed Learner ID, R2 storage behind `/files/`, helper service for AI, Junior without notes, teacher class view and impact counts. Owner: photos first, video later (S6; teacher-only, never public or to AI until a safe server blur exists); queued together with assessment |
| 0.5 | 2026-12-03 | Owner: contributor shares are reviewed fully automatically by the AI judge (project library spec §4b), not by a person |
| 0.6 | 2026-12-05 | Owner: photos of children allowed with automatic on-device face blur; uniforms allowed; a back-office face blur switch, off only with a recorded justification and after the lawyer's sign-off |
| 0.7 | 2026-12-05 | Step S1 split by Claude Code into SUB-1a to SUB-1d (`docs/next.md`). SUB-1a built: `evidence:` (shots from a site list, or the lesson's own named in `shot_names`), migration 0072, `apps/files` and ADR-0023. Built details: files are at most 200 KB and checked by their bytes; photos with EXIF or XMP are refused by the service as well as stripped on the phone; download links last 10 minutes; thumbnails are not made on the server (ADR-0023) |
| 0.8 | 2026-12-05 | SUB-1b built: a program opened from a lesson that asks for code keeps up to 30 versions (edits within a minute merge; the first is kept); the run check is "runs" after 3 s on the on-screen micro:bit without a Python error; Hand in in the editor opens `/lessons/<id>/hand-in/` (checklist, program with its run check and versions, three notes prompts with a name check, answer-sheet code, storage used), saved in the learner's outbox and sent with their session (about 35 KB compressed). First lesson with evidence: p2-display-01 |
| 0.9 | 2026-12-05 | SUB-1d built: *Work handed in* under each class on the account page (newest first, grouped by lesson; on time or late, run check, notes, answer-sheet code; *Open the program* opens it in the code editor through a 10-minute link); Well done, Try again (asks for changes) or See me, with a comment of at most 280 letters (migration 0073, `give_feedback`, audited without the comment); the learner sees earlier versions and the latest feedback on the hand-in screen (`my_hand_ins`); impact reporting measure *Work handed in* (per lesson, on time or late). Photo thumbnails come with SUB-1c |
| 0.10 | 2026-12-05 | SUB-1c1 built: guided shots, camera or gallery, 1280 px and about 150 KB, EXIF removed, the on-device face check (owner: BlazeFace back model with TensorFlow.js in WebAssembly, 615 KB, from `/models/`) and pixelated blur; known limit: very small faces can be missed (B134). The switch and thumbnails are SUB-1c2 |
| 0.11 | 2026-12-05 | SUB-1c2 built: the *Photo face blur* switch (lawyer's sign-off recorded by the owner first, justification, audited), enforced by the database; photo thumbnails in the teacher's class view |
| 0.12 | 2026-12-05 | SUB-2 split into SUB-2a (database: Collect hand-ins for a learner or a team, built and working, the teacher's uploads) and SUB-2b (the Collect screen); SUB-2a built |
| 0.13 | 2026-12-05 | SUB-2b built: the Collect screen (`/collect/`): class list or Learner ID (phone QR reader or typed), photos with the face check, the phone's program, built and working, the teacher's offline outbox |
| 0.14 | 2026-12-05 | SUB-3 split into SUB-3a (database: formal hand-ins against the evidence asked, camera only, late, second opportunity, locking and hashing; migration 0084) and SUB-3b (screens) |
| 0.15 | 2026-12-05 | SUB-3b1 built: the teacher's hand-ins per task (authenticate, second opportunity) and the learner's hand-in status |
| 0.16 | 2026-12-06 | SUB-3b2 built: handing in a school task from the learner's page (camera only, offline, refused hand-ins kept with the reason); SUB-3b3 is Collect for a task |
| 0.17 | 2026-12-06 | SUB-3b3 built: Collect for a school task (`collect_task`; late by when the teacher recorded it) |
| 0.18 | 2026-12-08 | §3.5b: a circuit from the electronics lab as evidence (electronics lab EL-d3) |
| 0.19 | 2026-12-15 | §6.1: owner decision, AI checks and video go ahead under the rules of shared projects and competitions (provider, consent, people decide, switches) |
| 0.20 | 2026-12-15 | SUB-4a1 built: the checking job behind the `ai_checks` legal switch (migration 0223; `docs/legal/lawyer-review.md` §2.2a, §3.2), consent per learner, verdicts and tips from fixed lists |
| 0.21 | 2026-12-15 | SUB-4a2 built: the parent's consent tick (shown only while `ai_checks` is on), "AI checked" for the learner and the class's teachers (migration 0224) |
| 0.22 | 2026-12-15 | SUB-4b built: photos of builds in the AI check, only those the face check passed or blurred; photo tips (migration 0225) |
| 0.23 | 2026-12-16 | SUB-4c built: any AI check sent to the teacher, answered by their feedback (migration 0226) |
| 0.24 | 2026-12-16 | SUB-6a built: video in the database and files service behind the `video` switch and the parent's video consent (migration 0233) |
| 0.25 | 2026-12-16 | SUB-6b1 and SUB-6b2a built: the recorder, the face check on sampled frames, Wi-Fi only by default, and *A short video* on the hand-in screens (migration 0234) |
| 0.26 | 2026-12-16 | SUB-6b2b and SUB-6b2c built: the parent's video control; formal tasks that ask for a video (migration 0235) |
| 0.27 | 2026-12-16 | SUB-6c built: the back office's video screen |
| 0.28 | 2026-12-16 | SUB-4d1 built (migration 0255): remote build challenges in the database. The `build_remote` format runs: teams as for real-robot events, judges, no event day, its own competition switch and module `remote_builds` (off like the others). A team member hands in with `hand_in_competition` (context `competition`, the team's id as the reference; each hand-in again a new version, only while the challenge is open and switched on); judges see each team's latest hand-in (`competition_hand_ins`, photos that passed or were blurred, notes and code; no videos) and score it with the showcase rubric (works, design, explain, teamwork) after hand-ins close, within the grace days. Still to come: the pages (SUB-4d2), the AI's first score with people confirming (SUB-4d3) and the gallery after a person's review (SUB-4d4). |
| 0.29 | 2026-12-16 | SUB-4d2 built: the pages. A learner's page links to `/remote-build/` while their team has a remote build challenge open (`my_remote_builds`); the hand-in screen there takes 1 to 5 photos (faces blurred as for lessons) and optional notes, for the whole team, and sends them through the outbox to `hand_in_competition` (now with the notes; a refusal stays on the phone with the reason). No video (judges don't see videos) and, for now, no program (the editor keeps drafts for lessons only). The judge app shows each team's latest hand-in (photos through signed links, notes) beside the rubric, with no run number. |
| 0.30 | 2026-12-16 | SUB-4d3 built (migration 0256): the AI's first score. Once a remote build challenge closes, the helper service takes each team's latest hand-in under a random run id (behind `ai_checks`, and only when every team member has AI checks consent and at least one photo passed the face check), sends the brief, the notes without names and up to four photos, and records only numbers: works, design, explain and teamwork (0 to 5) and how sure it is. The AI's score is provisional: it counts in the standings only for a team no person has scored, the judge app shows it with *Written by AI. AI can be wrong.*, and results can't be confirmed until a person has scored the top three, every team within 5% of third place and every score the AI was less than 60% sure of. |
| 0.31 | 2026-12-16 | SUB-4d4a built (migration 0257): the remote build gallery in the database, behind the new `remote_build_gallery` legal switch (off until the lawyer signs off), the organiser's choice per challenge (public challenges only) and every team member's parent's *build gallery* consent (a new consent control, off by default; withdrawing it takes the entry down at once). After hand-ins close a person reviews each team's latest hand-in, confirms that nothing in it names or shows a person, a school or anything unsafe, and chooses one to four photos that passed the face check or were blurred, and whether the notes show; declined entries never show. The public gallery shows the photos and chosen notes only, never the team's name, its members or the school; the files service serves a shown photo at `/files/gallery/<entry>/<item>`, cached for five minutes, so an entry taken down leaves quickly. Every review, switch and take-down is audited. The pages come in SUB-4d4b. |
| 0.32 | 2026-12-16 | SUB-4d4b built: the gallery's pages. Organisers of a remote build challenge get *Gallery of builds* on the competitions page: the gallery switch (public challenges only), a note while the legal switch is off, and after hand-ins close each team's latest photos (through signed links) to pick from, the notes with *Show the team's notes too*, the person's check tick and *Show in the gallery*, *Don't show* or *Take it down*. Anyone who can see a closed challenge opens its *Gallery*: entries numbered Build 1, 2…, photos from `/files/gallery/`, the chosen notes, no team name. Parents turn *Galleries of builds* on or off per child on Your account while the switch is on (notice 1.0, wording to be checked by the lawyer). SUB-4 is complete. |
| 0.33 | 2026-12-24 | Modules MOD-g4k built: Collect mode is a sub-switch of submissions (`submissions.collect`, site switch `collect`, on; migration 0421); off, the page and class card say so and the database refuses new Collect hand-ins |
