# Spec: Foundation workspaces, programmes and lessons

> **Version:** 0.27 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-11, planning chat)
> Depends on: M5 accounts, organisations, classes and consent (`docs/specs/M5-teach.md`), the lesson format (ADR-0004, CLAUDE.md §6), the back office (`docs/specs/back-office.md`), legal switches (migration 0091), the AI helper service (ADR-0018), impact reporting (`docs/specs/impact-reporting.md`), parent engagement, kit store, event builder (external organisers).

## 1. Purpose

Foundations, NGOs and similar organisations run their own coding and robotics programmes. They need:

- **their own workspace**, like a school or club, with their own name and branding;
- **their own programmes**, built from our lessons and their own;
- **their own lessons**, which only their members see, released to the public library only when their licence says so;
- **reports**: their learners count in our impact reporting and in theirs, and we send them **performance reports** monthly or when asked.

The licence agreement with each foundation decides what they may do, and every choice is a switch in the back office. This keeps us flexible: one platform, different terms per foundation.

## 2. Owner decisions (2026-12-11)

1. A foundation gets its own workspace, managed in a **Foundation console** on the main site (not our back office).
2. **Programmes** are built from public lessons and the foundation's own lessons.
3. The foundation's own lessons are **locked**: only signed-in members of that foundation can open them, checked by the server.
4. **Release to the public library** is a switch per foundation (and per lesson), set from the licence: stay ring-fenced, release after a set time, or public now. When an agreement ends, the licence decides whether the lessons are withdrawn or become public.
5. **No Robots For All review of ring-fenced foundation lessons.** The foundation is accountable for its content, as the licence states. Safeguards stay (§6).
6. **Robots For All reviews every foundation lesson before it enters the public library.**
7. **AI help to draft lessons** sits behind a switch per foundation, set from the licence. All accountability for the content stays with the foundation.
8. Foundation learners count in **our impact reporting** and in the **foundation's own reports**.
9. We give each foundation **performance reports monthly, or on demand**.

**Owner decisions (2026-12-13, on the draft licence outline; lawyer review §3.3):**

10. **Who reviews what.** Inside its workspace the foundation serves its own people (its members, centres and schools) and stays accountable for its own lessons: no review by us. Our review applies only where a lesson is exposed to **our** public, the public library (decision 6, FO-23).
11. **No subdomain.** A foundation's pages live on `robotsforall.org.za` under a path (for example `/f/<name>/`), never on a subdomain or its own domain (ADR-0002, zero-rating).
12. **One learner profile for life.** Foundation learners use the same single profile as every learner (M5 FR-31 to FR-35): the foundation and its schools link to it, never own it. When the learner leaves or the agreement ends, the **family chooses** to keep the learner's own account, progress on our lessons, badges and certificates, or to delete it (§6.10).
13. **Our enrolment and consent for everyone.** Parents consent through our own enrolment form (M5) for foundation learners too, whether a foundation, its centre or a school in its programme enrols them. Adults accept the terms of use; children get a short rules page instead of a click-wrap.
14. **Licences per site only** (owner, 2026-12-20, for every buyer: foundations, sponsors, private schools, colleges, centres): a licence covers named schools (by EMIS number) and other sites, each with **unlimited learner accounts**, priced by a size band from the site's enrolment; never per learner, educator or seat. Limits in the back office count **sites**, never members (modules §5.7). Outline v3.1: `docs/legal/foundation-licence-outline.md`.

**Owner decision (2026-12-20, foundation page):** the public foundation page (`/for-foundations/`, `docs/specs/foundation-page.md`) names live classes and a foundation's own lessons with **no status chip**; the owner explains the stages to each foundation himself. Its *Talk to us* enquiries are kept for the back office only until the owner chooses an email address for them.

## 3. Scope

In: the `foundation` kind of organisation; the Foundation console; centres; staff roles; programmes; locked foundation lessons (write, check, publish, serve, offline); automatic safety checks; the takedown switch; the licence switches; release to the public library through our review; AI drafting; impact and performance reports; the end of an agreement.

Out (for now): foundations charging their own learners; selling foundation lessons; foundation lessons in other foundations' programmes (unless public); a foundation editing our lessons; changes to the extension folder format (CLAUDE.md §4 reminder), which this spec doesn't depend on.

## 4. Roles

| Role | Who | Can |
|---|---|---|
| **Foundation admin** | Named by the foundation, verified by us | Everything in the console for that foundation: staff, centres, branding, programmes, reports, data export |
| **Content editor** | Foundation staff | Write and change the foundation's lessons; use AI drafting when switched on |
| **Content checker** | Foundation staff, a different person from the lesson's editor | Sign off a lesson (`reviewed_by`) so it publishes to the foundation's members |
| **Facilitator** | Foundation staff at a centre | The teacher console for their classes (M5), as a teacher in a school |
| **Learner** | Child or adult, joined through the M5 consent flow | Their foundation's programme, including locked lessons |
| **Robots For All** (back office) | Our staff | Verify the foundation; set its switches; review lessons for public release; take down any lesson; read reports |

Admins, editors and checkers sign in with an authenticator app (MFA).

## 5. Journeys

- **Joining.** A foundation registers; we verify it (as for event organisers, CLAUDE.md §7: verified and consented first). We record its signed licence in the back office and set its switches. Its admin invites staff and adds centres.
- **A programme.** The admin builds *Robotics Year 1*: picks public lessons and the foundation's own, sets the order and the pacing per term, and assigns it to centres and classes. Learners see it on their home page with the foundation's name and logo.
- **A lesson.** An editor writes a lesson in our format, with a preview as phone page, slides and print. The automatic safety checks run. A checker signs it off and it publishes to the foundation's members only.
- **AI drafting (switched on).** The editor asks for a draft from an outline. The draft is marked AI-generated, passes the same checks and needs a checker's sign-off.
- **Release.** When the licence's date comes, or the admin asks and the licence allows it, the lesson goes to our review. Once we approve, it joins the public library with the foundation's credit.
- **Reports.** On the 1st of each month the admin gets the performance report for last month; any time, they can make one for a chosen period, centre or programme.
- **Agreement ends.** The licence's end setting applies: the lessons are withdrawn, stay as they are for existing members until a date, or become public through our review. The foundation can export its data first.

## 6. Requirements

### 6.1 Workspace

| ID | Requirement |
|---|---|
| FO-1 | A new kind of organisation, **`foundation`**, registered behind the legal switch **`foundations`** (off until the lawyer signs off the licence template, §9) and verified in the back office before anyone can use it. |
| FO-2 | **Centres**: a foundation has one or more centres (name, province, area; no street address needed). Classes belong to a centre. |
| FO-3 | **Staff roles** of §4, invited by email, removed by the admin; every staff action goes to an audit log the admin can read. |
| FO-4 | **Branding**: logo and up to two colours, checked for WCAG AA contrast (as event builder EV-26); shown on the foundation's programme pages, certificates, badges and reports, with Robots For All smaller as the service provider (CLAUDE.md §10 exception, extended to foundations). Files served from our domain. |
| FO-5 | The **Foundation console** lives on the main site, behind sign-in, with row-level security; it never reaches the back office's tools. |

### 6.2 Programmes

| ID | Requirement |
|---|---|
| FO-6 | A **programme**: name, grade band, terms or weeks, an ordered list of lessons (public lessons and the foundation's own), optional notes per lesson for facilitators. |
| FO-7 | Programmes are assigned to centres and classes; learners see the programme's next lesson on their home page. |
| FO-8 | A **CAPS coverage** view per programme from the lessons' `caps` codes (caps-reference). |
| FO-9 | A withdrawn or taken-down lesson in a programme shows *No longer available* to everyone and is flagged to the admin. |

### 6.3 Foundation lessons

| ID | Requirement |
|---|---|
| FO-10 | Same **lesson format** as ours (CLAUDE.md §6): front matter, PRIMM sections, templates, parts, safety, assessment. Extra facts: `organisation` (the foundation's id) and `visibility` (`organisation` or `public`). |
| FO-11 | Stored in the database and a file store, **not** in the repo, until released (§6.5). |
| FO-12 | **Locked**: served only to signed-in members of that foundation (learners in its classes, its staff), checked by the server on every request. Not listed in the public library, search, sitemap or any public count. |
| FO-13 | **Offline**: once opened by a member, the lesson is cached on that device as other lessons are, and removed from the cache when the member leaves the foundation or the lesson is withdrawn (checked at the next connection). |
| FO-14 | Lessons are marked *By <foundation>. Not reviewed by Robots For All.* on screen and in print, until our review for public release. |
| FO-15 | **Translations** follow our rules (`index.<lang>.md`, `translated_from`), signed off by the foundation's checker. |

### 6.4 Safeguards (no Robots For All review while ring-fenced)

| ID | Requirement |
|---|---|
| FO-16 | **Automatic safety checks**, the same as for our lessons, run on every save and before publishing: the schema; at least one safety note; no coin or button cells; no mains; batteries and voltages within our limits (6 V); links valid; pictures without words. A lesson that fails cannot publish. |
| FO-17 | **Sign-off**: a content checker who is not the lesson's last editor fills `reviewed_by`; AI-drafted lessons (`ai_generated: true`) need it too. |
| FO-18 | **Takedown**: Robots For All can hide any foundation lesson at once from the back office (reason recorded), whatever the licence says; the foundation admin is told and sees the reason. |
| FO-19 | **Reporting a problem**: a *Report a problem* link on every foundation lesson goes to the foundation's admin and to us. |

### 6.5 Licence switches and release

| ID | Requirement |
|---|---|
| FO-20 | Back office → *Foundations* → a foundation: the **licence record** (signed date, licence version, start and end dates, the person who recorded it) and its switches: `private_lessons` (on or off), `ai_drafting` (on or off), **release mode** (`ring_fenced`, `after_duration` with a duration in months from each lesson's first publication, or `public_now`), **on agreement end** (`withdraw`, `keep_for_members_until` a date, or `public`). |
| FO-21 | Every switch starts **off / ring-fenced** and can be set only after the licence is recorded; every change is in the audit log. Switches are checked by the server, not only by pages. |
| FO-22 | **Per-lesson override**: the foundation admin can ask to release a lesson early or keep one back; the back office approves if the licence allows it. |
| FO-23 | **Release to the public library** always goes through **our review**: the lesson becomes a pull request into `content/lessons/<id>/` through the back office's GitHub App (ADR-0011) with `status: in_review`, credited to the foundation, and follows our normal publish rules (`reviewed_by`, `build_tested_by`). Until we approve, it stays ring-fenced. |
| FO-24 | **Release is final in practice**: the console tells the admin before release that public lessons can be printed and kept offline by anyone. |
| FO-25 | **End of agreement**: the *on agreement end* setting runs on the end date; the admin gets 30 days' notice and a data export (FO-36). |

### 6.6 AI drafting

| ID | Requirement |
|---|---|
| FO-26 | Behind `ai_drafting` per foundation, off by default. Runs through our helper service (ADR-0018); keys never reach the browser. |
| FO-27 | The editor gives an outline (grade, mechanism or topic, parts, time); the helper returns a draft in the lesson format. Names and personal data are stripped before the call; prompts are logged without personal data. |
| FO-28 | Drafts are `ai_generated: true`, pass FO-16 and need FO-17's sign-off. The console says the foundation is accountable for the content. |
| FO-29 | **Caps** per foundation per day and per month (back-office settings); usage and cost shown to the foundation admin and to us. The licence says who pays beyond a free allowance. |

### 6.7 Impact data and reports

| ID | Requirement |
|---|---|
| FO-30 | Foundation activity feeds **our impact reporting** like schools and clubs (counts only, minimum group size 10, the same measures, including gender and age band once, paper use). Reports can be filtered by organisation kind `foundation`. |
| FO-31 | The **foundation's impact report** in the console: the same report builder scoped to its own organisation (learners reached, by centre, grade band, gender, age band; lessons started and completed; badges; before-and-after checks; paper use), counts only, minimum group 10. Exports as PDF and CSV. |
| FO-32 | **Performance report** per foundation, made on the 1st of each month for the month before and **on demand** for any period, centre or programme: active learners and classes per centre; programme progress (lessons completed against the plan, per class); attendance where facilitators record it; before-and-after check gains; badges and certificates; facilitator activity (classes run, lessons taught); use of the foundation's own lessons; problems reported and takedowns; AI drafting use and cost; paper use; kits requested and received. Counts and percentages only, no learner names; groups under 10 are shown as *fewer than 10*. |
| FO-33 | Monthly reports go to the foundation admins by in-app inbox and by email through the notify service (PE channels), as a PDF on our domain; the back office keeps a copy and can resend or make one for any foundation. |
| FO-34 | Facilitators keep their normal per-learner view of their own classes (M5). Leadership reports above class level never show individual learners. |
| FO-35 | Our back office sees every foundation's performance report and a comparison across foundations (counts only). |

### 6.8 Data

| ID | Requirement |
|---|---|
| FO-36 | **Export**: the admin can export the foundation's lessons (in our lesson format), programmes and reports at any time. Learner data follows M5's rules and the licence's data terms. |
| FO-37 | **Who is responsible for learners' data** (responsible party and operator under POPIA) is set by the licence and the data-processing agreement (§9); until signed off, the `foundations` switch stays off. |

### 6.9 Competitions and events (owner, 2026-12-12)

| ID | Requirement |
|---|---|
| FO-38 | A foundation can run **community competitions** for its own centres and classes (for example centre against centre) and chooses who sees the leaderboard, as schools and clubs do. Needs the competition switches (competitions CP-36 to CP-38) and the per-foundation licence switch **`competitions`** (off by default). |
| FO-39 | A verified foundation can run **events** from published event-builder templates without registering again as an event organiser. Needs `hosted_events` (event builder EV-32) and the per-foundation licence switch **`events`**, set to `members_only` or `open` (outsiders may enter); guest teams also need `guest_teams`. |
| FO-40 | The foundation's branding (FO-4) on its competition and event pages, big screen, sheets and certificates. |
| FO-41 | Competition and event figures in the foundation's impact report and monthly performance report (FO-31, FO-32), counts only. |
| FO-42 | Competitions and events for members are part of the workspace; open events can be a paid add-on (an amount set in the back office; the funding model is parked). |
| FO-46 | **Events as a shopping list** (owner, 2026-12-18): the licence sets which event blocks a foundation may use and whether each is included or paid per event; ring-fence levels per event (members only, invite only, open; the `events` switch gains *invite only*); money from tickets and donations straight to the foundation's own payment account; its event templates stay ring-fenced; co-hosting with others. Detailed in event builder §4.6 (EV-63 to EV-68). |

### 6.10 Learners after a programme or agreement ends (owner, 2026-12-13)

| ID | Requirement |
|---|---|
| FO-43 | **Enrolment and consent**: foundation learners are enrolled only through our enrolment (M5), with a parent's online confirmation, whoever enrols them (the foundation, a centre, or a school in its programme). The consent names the foundation. No foundation-specific enrolment form or click-wrap for children; adults accept the terms of use once (account, time, terms version logged). |
| FO-44 | **One profile**: a foundation learner's profile is the same one-for-life profile as any learner's (M5 FR-31, FR-32). A child already on the platform is linked, not enrolled again; joining a foundation adds a link, leaving removes it. |
| FO-45 | **The family's choice** when a learner leaves the foundation, or the agreement ends (FO-25): the parent (or the learner from 18, FR-34) is asked, in plain words, by the in-app inbox and the parent's channel, whether to **keep** the profile under our own privacy notice or **delete** it, with the portfolio download (FR-35) offered first. Kept: our lessons' progress, badges and certificates (as issued, with the foundation's branding) stay. Gone either way: the foundation's link, its staff's access, its own lessons (the device copy too, FO-13) and anything of the learner's held only for the foundation's programme (for example programme progress on its own lessons, kept only as a count). No answer in 60 days, or a reminder unanswered: M5's rule applies (kept while another class, club, event or the parent's account still uses it, otherwise deleted, FR-33). |
| FO-45a | **Leaving during the agreement** (owner, 2026-12-13): a learner may be on the platform outside the foundation, so leaving (moving schools, a class ending) removes only the foundation's link; the profile, progress, badges and certificates stay, and the learner is never disadvantaged for moving. The foundation's admins, its data protection officer among them, are told by nickname for 30 days. The keep-or-delete question (FO-45) is asked only when the agreement ends. |
| FO-45b | **Reminders** (owner, 2026-12-13): at 30 days, then every 10 days up to 60 (days 30, 40 and 50). |
| FO-45c | **No answer in 60 days** (owner, 2026-12-13): a profile still in use (another class, or a parent who signed in since we asked) is kept; any other goes on our data protection officer's list and is deleted only when they confirm, as M5's deletions are. |
| FO-45d | **Parents who don't use the app** (owner, 2026-12-13): the question goes by email with a one-time link as well as the in-app inbox. The link can only keep the profile; deleting needs the parent to sign in, so the portfolio is offered first. |
| FO-45e | **Built** (FO-j1, migration 0194): the daily job ends agreements past their end date, asks, reminds and lists. |
| FO-46 | **Certificates outlive the agreement**: verification codes (FR-29) keep working after the agreement ends and after a profile is deleted. |
| FO-47 | **Reports keep counts only**: the foundation's and our impact figures for its learners stay as counts after they leave; nothing personal is kept for the foundation. |
| FO-48 | **Foundation pages on a path**: the workspace, programme pages and branded pages live under `robotsforall.org.za/f/<name>/` (or the existing `/foundation/` pages); no subdomain or other domain. |

### 6.11 Licence per school or centre (owner, 2026-12-13)

| ID | Requirement |
|---|---|
| FO-49 | **The unit is a school or centre, never a learner.** A foundation's licence record (FO-20) lists the schools (by EMIS number) and centres it covers; every learner enrolled there is covered, with no seat count and no seat reallocation. Modules and limits (modules §5.7) are granted per school or centre. **Price on a sliding scale by school size** (owner, 2026-12-13): bands by learners enrolled (for example up to 300, 301–800, over 800), the band taken from the school's enrolment at the start of the term; amounts set when the funding model is unparked. |
| FO-50 | **Kits are separate from the licence.** Where sponsored kits are fewer than learners, nobody is shut out: every learner keeps the lessons, the editor and the simulator; the foundation, organisation or school sets how many kits each school or class has, and the platform shows learners per kit and suggests group sizes (class kits, robot-parts-next). |
| FO-51 | **Adding or removing a school** is a licence change by an owner in the back office, with its reason in the audit log; a school removed keeps its learners' own profiles (FO-45) and core learning. |

## 7. Threat notes

- **Locked lessons leaking:** every request checked by the server (membership, foundation switch, lesson status); short-lived signed links for images and templates; no lesson text in public caches, the sitemap or the public service worker's shared cache.
- **A foundation publishing unsafe content:** FO-16 checks, FO-17 sign-off, FO-18 takedown, FO-19 reports; public release always reviewed by us.
- **Staff accounts:** MFA for admins, editors and checkers; least-privilege row-level security per foundation; audit log.
- **AI drafting abuse or cost:** switch, caps, no personal data, logs without personal data.
- **Children's data in reports:** counts only above class level, minimum group 10.
- **Branding misuse:** contrast checks; logos reviewed at verification; Robots For All shown as the service provider.

## 8. Acceptance criteria

1. A verified foundation can add centres, staff and classes, and learners join through the consent flow.
2. A programme mixing public and foundation lessons shows to its classes in the right order with the foundation's branding.
3. A foundation lesson that fails a safety check cannot publish; one signed off by a checker publishes to members only.
4. A signed-in non-member, a signed-out visitor and a member of another foundation all get *not found* for a locked lesson; a member can open it offline after first opening it.
5. With release mode `after_duration`, the lesson goes to our review on the right date and only joins the public library after our approval.
6. Takedown hides a lesson everywhere within a minute and tells the foundation.
7. With `ai_drafting` off, no drafting control appears and the server refuses drafting calls.
8. The monthly performance report arrives on the 1st, shows no names and no groups under 10, and matches the on-demand report for the same month.
9. Foundation learners appear in our impact reports and in the foundation's, with the same counts.

## 9. Legal (the lawyer review pack, `docs/legal/lawyer-review.md` §3.2)

The licence template and its terms: accountability and indemnity for foundation content; the platform's liability as host; durations and release; what happens at the end; the content licence for released lessons (for example Creative Commons with credit); AI-drafted content; the data-processing agreement (responsible party and operator); performance reports. The `foundations` legal switch stays off until the lawyer signs off.

## 10. Work plan (queued in `docs/next.md`)

- **FO-a** workspace: the `foundation` kind behind `foundations`, verification, centres, staff roles, branding, the console shell, audit log (FO-1 to FO-5). In two parts: **FO-a1** the database *(built 2026-12-11, migration 0161)*; **FO-a2** MFA on the main site and the console shell *(built 2026-12-11: `/foundation/` behind the `foundations` site switch; authenticator apps through the `/db/` allow-list)*.
- **FO-b** programmes (FO-6 to FO-9). In two parts: **FO-b1** building programmes *(built 2026-12-11, migration 0162)*; **FO-b2** the learner's next lesson and class progress.
- **FO-c** foundation lessons: store, editor and preview, locked serving, offline (FO-10 to FO-15). Claude Code decides the service (an ADR, like other Workers that hold a binding). In four parts: **FO-c1** the lesson store *(built 2026-12-11: ADR-0028, migration 0164, `apps/lessonstore` on `/lesson-store/`)*; **FO-c2** editor and preview *(built 2026-12-11)*; **FO-c3** members open them, offline *(built 2026-12-11: migration 0165, `/foundation/lesson/`; learners mark a foundation lesson finished, as it has no answer sheet)*; **FO-c4** pictures and translations, in two: **FO-c4a** pictures *(built 2026-12-11: migration 0166, the bucket behind the lesson store, signed links, kept offline)*; **FO-c4b** translations *(built 2026-12-11: migration 0167)*.
- **FO-d** safeguards: checks, sign-off, takedown, problem reports, labels (FO-16 to FO-19).
- **FO-e** licence switches and release through our review, end of agreement (FO-20 to FO-25).
- **FO-f** AI drafting (FO-26 to FO-29).
- **FO-g** impact and performance reports, monthly and on demand (FO-30 to FO-35).
- **FO-h** export and data (FO-36, FO-37).
- **FO-i** competitions and events (FO-38 to FO-42), after competitions CPT-8 (the switches).
- **FO-j** learners after a programme or agreement ends: one profile, our enrolment and consent, the family's choice, path not subdomain (FO-43 to FO-48).
- ⏸ Owner review on the drafts preview, then a pilot with one foundation once the lawyer signs off.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-11 | First draft from the planning chat (owner decisions 2026-12-11) |
| 0.2 | 2026-12-11 | FO-a1 built (migration 0161): staff invited by a one-time link the admin sends (no invitee email stored, as M5) |
| 0.3 | 2026-12-11 | FO-a2 built: the Foundation console on `/foundation/` and authenticator-app sign-in on the main site |
| 0.4 | 2026-12-11 | FO-b1 built (migration 0162): one programme per centre and per class, a class's own first; CAPS coverage against the CAPS reference for the band |
| 0.5 | 2026-12-11 | FO-b2 built (migration 0163): the learner's home page shows the class programme's next lesson from their answer-sheet records, with the foundation's name and logo; facilitators' notes are never sent to learners |
| 0.6 | 2026-12-11 | FO-c1 built (ADR-0028, migration 0164): the lesson store Worker on `/lesson-store/`, the only writer of foundation lessons, running our own lesson checks; sign-off by a checker who is not the last editor, for the text checked; members-only reads |
| 0.7 | 2026-12-11 | FO-c2 built: the lesson editor in the Foundation console (plain fields for the facts, the Markdown text with the phase's steps), checked by the lesson store, previewed as phone page, slides and print; checkers sign off and take back, the admin removes |
| 0.8 | 2026-12-11 | FO-c3 built (migration 0165): members open a foundation lesson on `/foundation/lesson/` through the lesson store, with the FO-14 label on screen and in print; the copy kept offline per member and deleted when the store no longer lists it; foundation lessons in programmes, finished by the learner |
| 0.9 | 2026-12-11 | FO-c4a built (migration 0166): lesson pictures in a private bucket held by the lesson store, made safe on the phone (faces always blurred, camera details removed), served by signed links, kept offline with the lesson; a changed picture needs sign-off again |
| 0.10 | 2026-12-11 | FO-c4b built (migration 0167): translations of a foundation's lessons in the site's languages, checked by the lesson store against the English, signed off by a checker who is not the last editor; members choose the language, and a translation made before the English changed says so |
| 0.11 | 2026-12-11 | FO-d1 built: FO-16's automatic safety checks run in the lesson store on every save of a lesson or translation, the same rules as the helper's answers and our own lessons (all of which pass them); photos are looked at by the checker, since words in a photo can't be checked automatically |
| 0.12 | 2026-12-11 | FO-d2 built (migration 0168): takedown from the back office's *Foundation lessons* screen, with the reason shown in the foundation's console, and no sign-off until we let the lesson back; *Report a problem* on every foundation lesson (learners pick a reason only, adults may add a note), seen by the foundation's admin and our moderators, never with who sent it |
| 0.13 | 2026-12-11 | FO-e1 built (migration 0169): the licence record and switches in the back office's *Foundations* screen (owners), everything off until set, each change with its reason in the audit log; `private_lessons` checked by the server for writing and reading a foundation's own lessons, only while the licence is in force |
| 0.14 | 2026-12-11 | FO-e2 built (migration 0170): early release and keep back asked by the admin and decided by an owner; lessons due under the licence released only as a pull request into `content/lessons` (in review, credited), recorded once; the console warns before an early release and 30 days before the licence ends; the end of agreement is worked out from the licence when read |
| 0.15 | 2026-12-11 | FO-f built (migration 0171): AI drafts from an outline (phases 1–3) written by the helper service, checked by FO-16's rules before they are kept, saved as AI-generated and signed off by the foundation; caps per day and per month set by an owner, use and cost shown to the foundation and to us |
| 0.16 | 2026-12-11 | FO-g1 built (migration 0172): foundation learners in our daily counts with their foundation, so our reports scope and filter by foundations; the foundation's own impact report in the console from the same counts, groups under 10 hidden, as CSV or print |
| 0.17 | 2026-12-11 | FO-g2 built (migration 0173): the performance report on demand in the console, for any period, centre or programme; counts and percentages only, learner counts under 10 shown as *fewer than 10*; attendance waits for a way to record it |
| 0.18 | 2026-12-11 | FO-g3 built (migration 0174): monthly reports made on the 1st for each foundation in force, kept, shown in the console's *Monthly reports* (new until opened, saved as PDF in the browser) and emailed to each admin with a link; the back office sees, resends and makes reports and compares foundations (counts only) |
| 0.26 | 2026-12-18 | Owner: FO-46, events as a shopping list for foundations (event builder §4.6) |
| 0.27 | 2026-12-20 | Owner decision 14: licences per site only for every buyer (unlimited learner accounts per site, size band from enrolment); site limits, never member limits |
| 0.25 | 2026-12-13 | FO-j3 built (migration 0195): a leaver's progress on the foundation's own lessons kept only as a count, shown in the performance report for the whole foundation; FO-48 checked by `scripts/foundation-path.test.ts` |
| 0.24 | 2026-12-13 | FO-j2 built: the keep-or-delete panel in *Children*, the one-time link page `/choose/` (keep only), *Who left* in the Foundation console, and the data protection officer's list on the back office's *Privacy* page |
| 0.23 | 2026-12-13 | Owner answers on FO-45 (FO-45a to FO-45e); FO-j1 built (migration 0194) |
| 0.22 | 2026-12-13 | §6.11 FO-49 to FO-51: licence per school or centre, never per seat; kits separate (owner) |
| 0.21 | 2026-12-13 | Planning chat: owner decisions 10–13 on the draft licence outline; §6.10 FO-43 to FO-48 (one profile, our consent, the family's choice to keep the account, no subdomain); FO-j queued |
| 0.20 | 2026-12-12 | FO-i built (migration 0177): licence switches `competitions` and `events` (off, members only, open) checked by the server with the competition switches; members-only takes entries from its own centres and classes; events without registering again (verified foundations, published templates); its branding on competition pages, big screen, sheets, badges and certificates; competitions, events, entrants and competition certificates in its reports; the open-event fee recorded, not charged |
| 0.19 | 2026-12-12 | FO-h built (migration 0175): the admin's export (lessons in our format with translations and pictures, programmes, monthly reports; any time, also after the end; audited; no learners' data) and the data-processing agreement recorded with the licence and shown in the console |
| 0.27 | 2026-12-20 | Owner: the public foundation page shows live classes and own lessons with no status chip (foundation page spec §2) |
