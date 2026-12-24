# Spec: Community project library (share, find, remix)

> **Version:** 0.25 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-02: reactions only, no comments; other defaults as recommended)
> Depends on: the submission kit and its contributor share (`docs/specs/submissions.md` §3.6, §4.3, S5), parts catalogue and recipes (`docs/specs/robot-parts-next.md`), Machines and Electronics topics, the code editor and simulator, M5 accounts and parent consent, back office review flow, impact reporting, CLAUDE.md §2, §7 and §8.

---

## 1. Purpose

Learners, teachers, coaches and adult makers share robots they built: photos, the program, the parts list, templates and how they made it. Others find them, build them, and **remix** them. The library grows our content for free, celebrates learners' work, and shows funders what children made.

The **lesson library** (`/lessons/`, filters by phase, grade, subject, mechanism, cost and language) already exists; this spec adds the **community** half next to it and one search over both.

## 2. Recommended defaults (owner can change)

1. **Every project is reviewed before it is public, fully automatically by the AI judge** (owner, 2026-12-03; §4b), and an under-18's project also needs a parent's approval. No person sits in the publishing path.
2. **Licences:** CC BY-SA 4.0 for designs, templates, photos and instructions; MIT for code (settled 2026-11-23). Owner (2026-12-13): community projects stay open source even though our own lessons are CC BY-NC-SA 4.0; the maker (or parent) agrees when sharing, and a lesson made from a project stays CC BY-SA 4.0.
3. **Credit:** nickname + school or club (the contributor can hide the school or club); never a full name for under-18s; adults may use their real name.
4. **No comments, no messaging, no follower counts.** Reactions work like WhatsApp reactions (§4a): one emoji per person per project from 👍 ❤️ 💡 🤩 🛠️, changeable, shown as counts without names. This removes the main grooming and bullying routes and the need to moderate text.
5. **Remix:** "Make my own version" copies the program and parts list into the learner's own space and credits the original; a published remix links back to it.
6. **Featured shelf** chosen automatically each month from the AI judge's quality score and reactions, with places kept for no-fee schools.

## 3. User journeys

- **Share (learner):** after handing in a lesson build (submission kit), tap **Share to the project library** → add a title from picture-and-word choices or free text (name-checked), difficulty, phase and grade, parts (from the catalogue), safety notes; see the licence in plain words → a parent approves in their account or by a buttons-only message → review → published, or "changes requested" with a reason the child can understand.
- **Share (adult):** start a share directly from **My projects**; same review.
- **Find:** `/projects/` lists community projects with the same filters as lessons (phase, grade, subject, machine, electronics topic, cost band, parts you have, language), sorted by featured, newest or most built. Each project page: photos, what it does, parts and cost (catalogue prices), templates to print, the program (open in the editor or simulator), how-to steps, safety notes, licence and credit, remixes.
- **Build it:** "Open in the editor" loads the program; "Print templates"; "You will need" with prices and Where to buy (adults only).
- **Remix:** "Make my own version" → edit → share as a remix (credits the original automatically).
- **Withdraw:** the contributor or their parent can withdraw any time; it disappears from public view at once.

## 4. Requirements

| ID | Requirement |
|---|---|
| PL-1 | Share flow reusing the submission kit's evidence (photos after the face check, program, notes); extras: title, description, steps (up to 12, each a photo and short text), parts from the catalogue, templates (SVG or PDF from our template tools, max 2 MB), difficulty, phase, grades, Machines and Electronics topics, safety notes. |
| PL-2 | Under 18: parent approval per project (account or buttons-only message); adults confirm the licence themselves. |
| PL-3 | **AI judge review** (§4b): every share is checked automatically and published, sent back with changes requested, or declined; the back office shows every decision with its reasons and scores (Content → Community projects) but nobody has to act on it. |
| PL-4 | Public project page on our domain, under 100 KB before photos; photos lazy-loaded at about 150 KB each; works offline once opened; printable how-to. |
| PL-5 | One search and filter for lessons and community projects (`/lessons/` and `/projects/` share the filter bar); "parts I have" filter using the catalogue. |
| PL-6 | WhatsApp-style reactions (§4a): press and hold or tap 🙂, a row of 👍 ❤️ 💡 🤩 🛠️, **one reaction per person per project** (change or remove it like WhatsApp), a bubble with the emoji and counts, counted without showing who; no comments, no messages. |
| PL-7 | Remix: copies the program and parts into the user's projects with an automatic credit line; published remixes link to the original and the original shows its remixes. |
| PL-8 | Featured shelf chosen automatically (quality score + reactions, places kept for no-fee schools); a featured badge for the contributor (badge rules in `content/badges`). |
| PL-9 | Withdraw at any time by the contributor or parent; a moderator can hide a project at once (report button for any signed-in adult). |
| PL-10 | Projects can be turned into official lessons: the back office can start a lesson draft from a project (AI may help draft PRIMM steps; the normal review and build test apply) with the contributor credited. |
| PL-11 | Statistics into impact reporting: projects shared, published, remixed and built (⭐), by phase, grade band, province and school type (counts only, minimum group size 10). |
| PL-12 | All words through i18n; titles and descriptions can be translated through the back office translation flow. |

## 4a. Rewards: maker levels, points and titles (owner, 2026-12-02)

Owner's idea: reward sharing with badges in 5 levels, points from reactions with different values, and 5 titles from the total points, all shown on the community portal and counted as data.

### Maker levels (badges): every 3 to 5 published projects
Only **published** projects count (passed the AI judge), so badges can't be earned with low-effort or rejected shares. Remixes count as projects.

| Level | Badge | Published projects | Badge bonus points |
|---|---|---|---|
| 1 | **Tinkerer** | 3 | 50 |
| 2 | **Builder** | 7 (+4) | 100 |
| 3 | **Maker** | 11 (+4) | 150 |
| 4 | **Engineer** | 16 (+5) | 250 |
| 5 | **Inventor** (top level) | 21 (+5) | 400 |

Badges are pictures without words (`content/badges`), shown on the maker's portal card and project pages. A teams' project counts for every member.

### Reactions, like WhatsApp (owner, 2026-12-02)
Reactions work the way they do on a WhatsApp message: someone reacts **to a submission** (a shared project) with one emoji.

- **How:** press and hold the project (or tap the 🙂 button under it) → a row of 5 emoji pops up → tap one. The emoji appears in a small bubble under the project with the total count.
- **One reaction per person per project.** Tapping a different emoji **changes** your reaction; tapping the same one again **removes** it (as on WhatsApp).
- **What people see:** the bubble shows the emoji used and the total; tapping the bubble shows the count for each emoji. **It doesn't show who reacted** (on WhatsApp you can see names; here we only show counts, so children can't be found or pressured through reactions). The maker gets a notice like "3 new reactions on your rhino robot".
- **Only kind reactions:** no 😂, 😢 or 👎, so a reaction can't be used to mock someone's work.

| Emoji | Meaning | Weight (points to the maker) |
|---|---|---|
| 👍 | Like | 1 |
| ❤️ | Love it | 2 |
| 💡 | Clever idea | 3 |
| 🤩 | Wow | 4 |
| 🛠️ | I built this | 5 |

**Remixes are not a reaction:** when someone **publishes** a remix of the project, the maker gets **8 points** automatically (it can't be tapped, so it can't be faked). The weights and the remix points are back-office settings.

Fairness rules: no points for reacting to your own or your team's projects; one reaction per account per project (changing it moves the points); accounts younger than 7 days don't give points; each account gives points for at most 20 reactions a day; a reviewer can remove reactions that look like swapping rings (the same few accounts always reacting to each other), and the system flags such patterns for review.

### Maker points and titles
**Maker points = badge bonus points + reaction points.** The total and the title show on the maker's portal card (nickname, school or club unless hidden, badge, title, points).

| Title | Maker points |
|---|---|
| **Spark** | 0–99 |
| **Trailblazer** | 100–399 |
| **Pioneer** | 400–999 |
| **Visionary** | 1 000–2 499 |
| **Legend** (top title) | 2 500+ |

Titles are earned by reaching the points, so every maker can climb; nobody loses a title because someone else did well. The thresholds are back-office settings.

**Top makers board:** the portal also shows the **10 makers with the most points this season** in each grade band (R–3, 4–6, 7–9, 10–12, adults), plus a no-fee-school board, so young learners and township schools aren't compared with adults or well-resourced schools. Boards reset each season; badges, titles and lifetime points never reset.

### Safety and wellbeing
- Nicknames only; a parent can hide their child from the boards (their card shows on their own projects only).
- No points for anything except published projects and reactions on them; no streaks, no daily-login points, no "you are falling behind" messages.
- Reaching a badge or title gives a certificate (certificate service) and a notice to the child (and to the parent, through parent engagement).

### Data
Into impact reporting (counts only, minimum group size 10): makers per badge level and title, time to each level, published projects per maker, reactions by kind, remixes, and the same split by grade band, gender, province and school type (quintile), including the share of Legends and Inventors from no-fee schools.

| ID | Requirement |
|---|---|
| PL-13 | Maker levels from published projects (3, 7, 11, 16, 21), badges and bonus points; team projects count for every member. |
| PL-14 | Reaction points (👍 1, ❤️ 2, 💡 3, 🤩 4, 🛠️ 5) plus 8 points for each published remix (automatic); weights as settings; with the fairness rules and swapping-ring flags. |
| PL-15 | Maker points, titles (Spark, Trailblazer, Pioneer, Visionary, Legend) with thresholds as settings; portal card; certificates and notices on new levels and titles. |
| PL-16 | Top makers boards per grade band and no-fee schools, per season; parent hide; lifetime levels and titles never reset. |
| PL-17 | Statistics into impact reporting as above. |

## 4b. Fully automated review: the AI judge (owner, 2026-12-03)

The owner's decision: **no human reviewer.** Every share is reviewed by the **AI judge**, the same judging service that scores remote build challenges in competitions (assessment spec §6.4), calling AI through the helper service (ADR-0018) under a random id per run, never a name, nickname or Learner ID.

### How a share is judged
1. **Gate checks (rules, free, instant):** parent approval present for under-18s; the on-device face check passed on every photo; no EXIF; text and code pass the name check; parts are all from the catalogue's safe list (no coin cells, no mains parts, nothing over 6 V); files are the allowed types and sizes. Any failure → **changes requested** with the reason, before any AI call.
2. **AI judge (one batched call):** looks at the photos (reduced resolution), the program, the notes, the steps and the parts list and answers a fixed checklist, each with a confidence:
   - **Child safety:** any person, face, body part, school uniform or badge, name, address, phone number, location clue (street sign, house number) in photos or text.
   - **Physical safety:** mains, coin or button cells, bare lithium packs, heat or flame, sharp tools without an adult-help note.
   - **Copyright:** branded characters, logos, commercial kit instructions, copied text.
   - **Appropriateness:** anything rude, scary, violent or unkind.
   - **Quality:** does the project show a working build; do the steps make sense; does the program match the description (also checked by running it in the simulator); a quality score 1–5.
3. **Decision rules (no person in the path):**
   - **Published** only when every safety, copyright and appropriateness item is a clear *pass* above the confidence threshold (default 0.9) **and** the quality score is 2 or more.
   - **Changes requested** when an item can be fixed (a face in a photo, a missing adult-help note, unclear steps, low quality, low confidence): the maker gets the reason in plain words and a picture hint, fixes it and shares again.
   - **Declined** for things that can't be fixed (unsafe design, someone else's work, inappropriate content), with the reason; repeated declines (3 in 30 days) pause sharing for that account for 14 days.
   - **Stricter for under-13s:** a photo containing any person at all (not only faces) is never published; the school name is hidden by default.
4. **Decision time:** within minutes; if AI is unavailable or over its cap, the share waits (never published unjudged) and is judged when the service returns.

### After publishing (still automatic)
- **Report button** (signed-in adults, and children's parents): a report **hides the project at once** and sends it back to the AI judge with the report reason; it comes back only if it passes again with the stricter under-13 rules applied to everyone. Three reports on one project → it stays hidden and the maker is asked to share a new version.
- **Reaction rings** are found and their points removed automatically (§4a).
- **Appeal:** the maker (or parent) can ask for a second look once per decision; the AI judge re-checks with a second, independent prompt; the stricter result stands.

### Keeping the AI judge honest
- **Calibration gate:** auto-publishing can't be switched on until the AI judge matches the expected answer on a test set of at least 300 example shares (real-looking, made by us, including faces, coin cells, logos and good builds): **100% catch rate on faces, names and unsafe parts**, and at least 90% agreement on quality. The test set reruns on every prompt or model change; a failure switches auto-publish off.
- **Kill switch:** the back office can turn auto-publishing off at once; shares then wait in "judging paused".
- **Accuracy sample (doesn't block anything):** each month the back office shows a random sample of 20 published and 20 declined shares, so the owner can see how the judge is doing; this never holds a project back.
- **Everything logged:** each decision with its checklist answers, confidences, model, prompt version and time (no personal data), visible in the back office.

| ID | Requirement |
|---|---|
| PL-18 | Gate checks before any AI call (parent approval, face check, EXIF, names, safe parts, file rules). |
| PL-19 | AI judge through the helper service with the fixed checklist, confidences, simulator run check and quality score; random id per run. |
| PL-20 | Decision rules: publish, changes requested, decline; thresholds as settings; stricter under-13 rules; share pause after repeated declines. |
| PL-21 | Reports hide at once and re-judge; three reports keep it hidden; one appeal per decision with a second independent check. |
| PL-22 | Calibration gate (300-share test set, 100% on faces, names and unsafe parts), kill switch, monthly accuracy sample, decision log. |

## 5. Technical notes

- Tables: `library_project` (owner, credit fields, licence, status, featured, withdrawn_at), `library_step`, `library_reaction` (counts per kind; a hashed account id per reaction only to stop doubles), `share_request` (from the submissions spec).
- Files in the `/files/` store (submissions spec, ADR-0023) under a public, cache-friendly path only after publication; drafts stay private.
- Project pages built on request by a small Worker route and cached at the edge (not in the static build, which would grow without limit), invalidated on change or withdrawal.

## 6. Privacy, child safety and threats (POPIA)

- Faces blurred on the device; EXIF removed; names checked in text and code; no full names for children; parent approval per project.
- No comments or messages: there is no channel for strangers to reach children.
- Report button and moderator hide; withdrawal works at once.
- Copyright: contributors confirm it's their own work; the AI judge declines obvious copies (a branded character, a logo, a commercial kit's instructions).
- Threats: an adult posting a project to attract children (adult projects reviewed like any other; no contact routes exist); a child's school named publicly (they or a parent can hide it; default for under-13s: school hidden).

## 7. Cost, scale and revenue

- Storage per project is small (photos at 150 KB); edge caching keeps serving cheap.
- Review cost is AI calls: rule checks first (free), then one batched AI judge call per share with photos at reduced resolution; well under a rand per project.
- Revenue (switch, off): a project can show a "Get the parts as a kit" link to the kit store (kit store spec) when every part is in a kit.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Unsafe builds copied by others | Safety review, battery-only rule, safety notes shown first |
| Review backlog | None: the AI judge decides within minutes |
| The AI judge publishes something it shouldn't | Strict pass rules (§4b), calibration gate before auto-publish, instant hide on a report, kill switch, monthly accuracy sample |
| Low-quality flood | Featured shelf and "most built" sorting; changes requested with simple reasons |

## 9. Work plan

1. **PL-a:** share flow (submissions S5), parent approval, the AI judge (§4b: gate checks, checklist, decision rules, reports, appeals, calibration gate, kill switch, decision log), publish and withdraw.
2. **PL-b:** public project pages, `/projects/` with the shared filter bar, offline and print.
3. **PL-c:** reactions, remix, featured shelf and badge, report and hide.
4. **PL-e: rewards** (§4a, PL-13 to PL-17): maker levels and badges, reaction points and fairness rules, maker points and titles, portal cards, top makers boards, certificates and notices, statistics.
5. **PL-d:** project → lesson draft, translations, statistics into impact reporting, kit link (switch off).

## 10. Acceptance criteria

- An under-18's project isn't public until a parent approves and the AI judge passes it; a project with a face, a name or a coin cell is never published; it shows a nickname and (unless hidden) the school.
- A project page has no comment box or messaging; reactions show counts only.
- A remix credits and links the original; withdrawing removes the project from public view at once.
- A maker's 3rd published project gives the Tinkerer badge and 50 points; a published remix of their project adds 8 points; a 🤩 adds 4, and changing it to 👍 leaves 1; self-reactions add nothing; 2 500 points gives the Legend title.
- Search returns lessons and community projects together, filtered by "parts I have".

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft with recommended defaults |
| 0.1 | 2026-12-02 | Owner approved: reactions only, no comments (status line updated; no other change) |
| 0.2 | 2026-12-02 | Owner: rewards (§4a): 5 maker levels every 3–5 published projects (Tinkerer, Builder, Maker, Engineer, Inventor), reaction points (Remixed 8, I built this 5, Great idea 1), maker points and 5 titles (Spark, Trailblazer, Pioneer, Visionary, Legend), top makers boards per grade band, data into impact reporting; step PL-e |
| 0.3 | 2026-12-02 | Owner: five reaction symbols with weights: 🔁 Remixed 8, ⭐ I built this 5, 🧠 I learned something 3, 🎨 Great design 2, 💡 Great idea 1 (weights as settings) |
| 0.4 | 2026-12-02 | Owner: reactions work like WhatsApp: one emoji per person per project from 👍 1, ❤️ 2, 💡 3, 🤩 4, 🛠️ 5, changeable or removable, counts shown without names; a published remix gives 8 points automatically and isn't a reaction (replaces v0.3's five symbols) |
| 0.5 | 2026-12-03 | Owner: review is fully automated by the AI judge (§4b, PL-18 to PL-22): gate checks, a fixed safety, copyright, appropriateness and quality checklist, strict publish rules, stricter under-13 rules, reports hide at once, calibration gate, kill switch; featured shelf automatic; no human reviewer |
| 0.6 | 2026-12-09 | PL-a1 built (migration 0143): learners share only while the `community_projects_children` legal switch is on (lawyer review §3.2); the share is gate-checked in the database and decided by fixed rules from the judge's checklist (published, changes requested, declined); a report re-judges with the under-13 rules; an appeal is judged by the first and a second prompt, the stricter standing; auto-publishing only after a passed calibration of the same prompt and model. PL-a in four parts (database, judge, share screens, back office) |
| 0.7 | 2026-12-09 | PL-a2 built: the AI judge runs in the helper service every five minutes (Claude Haiku 5.5, prompt `judge-1`, answers constrained to the checklist's JSON schema); the service's own gate checks (catalogue parts, file kinds and sizes, personal data in the words) come first; photos reach it from the files service for one run only. Calibration test set and runner as PL-a5 |
| 0.8 | 2026-12-09 | PL-a3 built: My projects on `/projects/mine/` behind the `projects` site switch; learners share from a hand-in, adults directly; the parent's yes on Your account; the share form offers only the catalogue's safe parts. The parent's inbox and WhatsApp message as PL-a3b |
| 0.9 | 2026-12-09 | PL-a4 built: Content → Community projects (owners and moderators); a moderator or owner hides a published project at once, the maker seeing "taken out" and sharing a new version (migration 0146) |
| 0.10 | 2026-12-09 | PL-b1 built: public reads of published projects and their files (migration 0147; files served from the hand-in's store through `/files/library/`, cached five minutes, rather than copied to a public path). Project pages as a static shell the address is rewritten to (PL-b2), like the newsletter archive, rather than a Worker route |
| 0.11 | 2026-12-09 | PL-b2 built: `/projects/` with the lessons' filter bar and "Parts I have" (also added to `/lessons/`; the ticks stay on the phone and are never sent), and each project at `/project/<id>/` (singular, so the address can't clash with `/projects/mine/`), read in the browser and kept on the phone for offline reading; photos kept by the service worker once seen |
| 0.12 | 2026-12-09 | PL-c1 built: reactions (migration 0148). The reaction keeps a sha256 of the account, so doubles are stopped and PL-e's fairness rules can run, but the account isn't stored. Learners react only while `community_projects_children` is on; at most 100 taps an hour per account. PL-c is split into reactions, report and hide, remix, featured |
| 0.13 | 2026-12-09 | PL-c2 built: the Report button and the back office's Reports section (migration 0149). Learners see "tell your teacher or a parent" instead of a Report button, since reports are for adults (§4b) |
| 0.14 | 2026-12-09 | PL-c3 built: remixes (migration 0150). *Make your own version* on a project page copies the program into the editor as "My version of …" and opens My projects with the original's parts; the share is marked as a remix only before it is first published, so a credit can't be moved later. A published remix links to the original while that stays public, and the original lists its published remixes |
| 0.15 | 2026-12-09 | PL-c4a built: the featured shelf (migration 0151). On the first of each month the files service's hourly job chooses it: the judge's latest quality score × 10 plus reactions at their point weights, one project per maker, nothing featured in the three months before, and places kept for no-fee schools (quintiles 1 to 3). 12 places and 4 kept places by default, set by owners in the back office (audited). It shows first on /projects/ and as "Featured in <month>" on the project page, only while a project stays public. PL-c4 is split into the shelf and the featured badge (PL-c4b) |
| 0.16 | 2026-12-09 | PL-c4b built: the Featured Maker badge (`content/badges/featured-maker.json`, a new badge audience "maker" with the rule kind `maker`, awarded in the database; migration 0152). A maker earns it for each project on a month's shelf, learner or adult, and keeps it if they withdraw the project, but not once a moderator removed it. Shown on My projects and in a *Badges for makers* group on /badges/. The badge is AI-drafted and waits for review like other badges |
| 0.17 | 2026-12-09 | PL-e1 built: maker levels, points and titles (migration 0153). A project counts once published and keeps counting if its maker withdraws it, not once a moderator removed it. A reaction's points are decided when it is made (an account at least 7 days old, at most 20 point-giving reactions in 24 hours; adults made before this release count as old enough), and changing it moves its points. The card is worked out when read, so a setting change shows for everyone at once. Five level badges (audience maker), the maker card on My projects, and the level and title on project pages. Team projects wait for teams in the library. PL-e is split into levels and points, top makers boards, and certificates, notices, flags and statistics |
| 0.18 | 2026-12-09 | PL-e2 built: top makers boards on /projects/makers/ (migration 0154). Season points are the points earned between a season's first and last day (content/seasons): point-giving reactions made then, remixes published then and the bonus of each level reached then; outside a season the boards are for the season that ended last, else the calendar year. Ten makers per board, R–3, 4–6, 7–9, 10–12, adults and no-fee schools (quintiles 1 to 3, from the maker's newest public project), with the nickname and school or club of that project and the lifetime level and title. Learners show only while children's projects are public. A parent unticks their child under *Top makers boards* on Your account to keep them off; projects and the child's own card are not affected |
| 0.19 | 2026-12-09 | PL-e3a built: certificates and notices (migration 0155). Titles get badges too (Trailblazer, Pioneer, Visionary, Legend; AI-drafted, wait for review). The files service's hourly job records each maker badge newly reached (levels, titles, Featured Maker) once: news on My projects until the maker closes it; for a learner with learning-record consent also a badge award, so their parent or teacher prints its certificate as for any badge; and a note in each parent's inbox (*Your child earned a badge*), sent on their channels within the caps. A badge reached is never taken away or announced again if a title drops later (a setting changed, a project removed). Adults get the news and badges but no certificate (certificates are for learners). PL-e3 is split into certificates and notices (e3a), swapping-ring flags (e3b) and statistics (e3c) |
| 0.20 | 2026-12-10 | PL-e3b built: swapping-ring flags (migration 0156). Under Community projects → Swapping rings, moderators and owners see two makers who gave each other at least 5 point-giving reactions each in the last 30 days, when those are at least half of all each gave. They remove every reaction between the two (both ways, with their points; maker cards change at once) or mark the pair as fine, which shows again only with newer reactions. Nobody is told; the reason goes in the audit log. Rings of three or more are left to reports and moderators' eyes for now |
| 0.21 | 2026-12-10 | PL-e3c built: statistics into impact reporting (migration 0157): makers by level, title and projects published (daily snapshots), projects published (original or remix), reactions by kind, and levels reached by time since the maker's first published project, split by the usual learner facts (grade band, gender, province, quintile) under the minimum group size. Reactions are counted by kind only, since who reacted is a hash. Time to each level is shown as time buckets, not averages, so it stays a count |
| 0.22 | 2026-12-10 | PL-d built (PL-10 to PL-12, kit link). **Project to lesson:** Lessons → Start a lesson from a community project (content editors and owners) reads the published project as the public sees it and opens a pull request with `content/lessons/<id>/index.md`: title, phase, grades, Machines and Electronics topics, catalogue parts with the top of each price range as the cost, safety notes, the description (Predict) and the maker's steps (Run), `status: draft`, `ai_generated: false`, every line a person writes marked “To write”, and the maker credited in the Teacher notes with the name the library shows. No photos are copied (they stay in the evidence store); Junior projects are started by hand because Junior lessons need missions; AI drafting of the PRIMM steps is left for later. **Translations:** titles and descriptions per language (migration 0158): a translator who reads the language writes a draft, another back-office person who reads it and reviews publishes it (never their own); only words of the project's current version show, so a new version hides them until translated again; on /projects/ and project pages, kept offline, marked with their language. **Statistics:** `library_published` now by phase; new `library_shared` (by phase, original or remix, with the maker's facts) and `library_built` (🛠️, by phase only) (migration 0159). **Kit link:** “Get the parts as a kit” when an available kit holds every part (enough of each), opening /store/#kits=… on those kits; needs the new `project_kits` site switch (off) and the store switch, never shown while a learner is signed in on the phone |
| 0.23 | 2026-12-13 | PL-a5a built: `npm run library-calibrate` (the judge on the test set in `apps/helper/test/calibration/set.json`, decided by the database's rules, recorded with `--record`); quality agreement is within one point; photo cases wait for the owner (PL-a5b) |
| 0.24 | 2026-12-20 | PL-a3b built: the parent's message when a share waits (inbox, then the parent's first channel through notify); WhatsApp's *Yes, share it* and *Not yet* buttons make the account page's decision, from the parent's own number only (migration 0325) |
| 0.25 | 2026-12-24 | Modules MOD-g4t built: sharing is a sub-switch of community projects (`community_projects.sharing`, site switch `project_sharing`, on; migration 0431), read for the platform, a kind and the organisation the share is credited to; off, My projects has no Share button and the database takes no new share or re-share; projects already shared stay, the judge carries on, and makers can still withdraw or appeal |
