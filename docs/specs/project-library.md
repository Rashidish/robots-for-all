# Spec: Community project library (share, find, remix)

> **Version:** 0.4 · **Date:** 2026-12-02 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-02: reactions only, no comments; other defaults as recommended)
> Depends on: the submission kit and its contributor share (`docs/specs/submissions.md` §3.6, §4.3, S5), parts catalogue and recipes (`docs/specs/robot-parts-next.md`), Machines and Electronics topics, the code editor and simulator, M5 accounts and parent consent, back office review flow, impact reporting, CLAUDE.md §2, §7 and §8.

---

## 1. Purpose

Learners, teachers, coaches and adult makers share robots they built: photos, the program, the parts list, templates and how they made it. Others find them, build them, and **remix** them. The library grows our content for free, celebrates learners' work, and shows funders what children made.

The **lesson library** (`/lessons/`, filters by phase, grade, subject, mechanism, cost and language) already exists; this spec adds the **community** half next to it and one search over both.

## 2. Recommended defaults (owner can change)

1. **Everything is reviewed by a person before it is public**, and an under-18's project also needs a parent's approval (submissions spec, CLAUDE.md §7).
2. **Licences:** CC BY-SA 4.0 for designs, templates, photos and instructions; MIT for code (settled 2026-11-23).
3. **Credit:** nickname + school or club (the contributor can hide the school or club); never a full name for under-18s; adults may use their real name.
4. **No comments, no messaging, no follower counts.** Reactions work like WhatsApp reactions (§4a): one emoji per person per project from 👍 ❤️ 💡 🤩 🛠️, changeable, shown as counts without names. This removes the main grooming and bullying routes and the need to moderate text.
5. **Remix:** "Make my own version" copies the program and parts list into the learner's own space and credits the original; a published remix links back to it.
6. **Featured shelf** picked by reviewers each month (good builds from no-fee schools are featured on purpose).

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
| PL-3 | Review queue in the back office (Content → Community projects): safety (battery-only, no mains, no coin cells, sharp tools need adult help), faces and personal details, copyright (not someone else's design), quality; approve, request changes (reason from a list plus optional note) or decline; AI pre-screen flags issues first but never approves. |
| PL-4 | Public project page on our domain, under 100 KB before photos; photos lazy-loaded at about 150 KB each; works offline once opened; printable how-to. |
| PL-5 | One search and filter for lessons and community projects (`/lessons/` and `/projects/` share the filter bar); "parts I have" filter using the catalogue. |
| PL-6 | WhatsApp-style reactions (§4a): press and hold or tap 🙂, a row of 👍 ❤️ 💡 🤩 🛠️, **one reaction per person per project** (change or remove it like WhatsApp), a bubble with the emoji and counts, counted without showing who; no comments, no messages. |
| PL-7 | Remix: copies the program and parts into the user's projects with an automatic credit line; published remixes link to the original and the original shows its remixes. |
| PL-8 | Featured shelf set by reviewers; a featured badge for the contributor (badge rules in `content/badges`). |
| PL-9 | Withdraw at any time by the contributor or parent; a moderator can hide a project at once (report button for any signed-in adult). |
| PL-10 | Projects can be turned into official lessons: a reviewer can start a lesson draft from a project (AI may help draft PRIMM steps; the normal review and build test apply) with the contributor credited. |
| PL-11 | Statistics into impact reporting: projects shared, published, remixed and built (⭐), by phase, grade band, province and school type (counts only, minimum group size 10). |
| PL-12 | All words through i18n; titles and descriptions can be translated through the back office translation flow. |

## 4a. Rewards: maker levels, points and titles (owner, 2026-12-02)

Owner's idea: reward sharing with badges in 5 levels, points from reactions with different values, and 5 titles from the total points, all shown on the community portal and counted as data.

### Maker levels (badges): every 3 to 5 published projects
Only **published** projects count (reviewed by a person), so badges can't be earned with low-effort or rejected shares. Remixes count as projects.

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

## 5. Technical notes

- Tables: `library_project` (owner, credit fields, licence, status, featured, withdrawn_at), `library_step`, `library_reaction` (counts per kind; a hashed account id per reaction only to stop doubles), `share_request` (from the submissions spec).
- Files in the `/files/` store (submissions spec, ADR-0023) under a public, cache-friendly path only after publication; drafts stay private.
- Project pages built on request by a small Worker route and cached at the edge (not in the static build, which would grow without limit), invalidated on change or withdrawal.

## 6. Privacy, child safety and threats (POPIA)

- Faces blurred on the device; EXIF removed; names checked in text and code; no full names for children; parent approval per project.
- No comments or messages: there is no channel for strangers to reach children.
- Report button and moderator hide; withdrawal works at once.
- Copyright: contributors confirm it's their own work; reviewers check obvious copies (e.g. a branded character) and decline.
- Threats: an adult posting a project to attract children (adult projects reviewed like any other; no contact routes exist); a child's school named publicly (they or a parent can hide it; default for under-13s: school hidden).

## 7. Cost, scale and revenue

- Storage per project is small (photos at 150 KB); edge caching keeps serving cheap.
- Review is the cost: the AI pre-screen and clear checklists keep it fast; volunteer reviewers can be added as a back-office role.
- Revenue (switch, off): a project can show a "Get the parts as a kit" link to the kit store (kit store spec) when every part is in a kit.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Unsafe builds copied by others | Safety review, battery-only rule, safety notes shown first |
| Review backlog | AI pre-screen, checklists, volunteer reviewers, a target of 5 working days |
| Low-quality flood | Featured shelf and "most built" sorting; changes requested with simple reasons |

## 9. Work plan

1. **PL-a:** share flow (submissions S5), parent approval, review queue with AI pre-screen, publish and withdraw.
2. **PL-b:** public project pages, `/projects/` with the shared filter bar, offline and print.
3. **PL-c:** reactions, remix, featured shelf and badge, report and hide.
4. **PL-e: rewards** (§4a, PL-13 to PL-17): maker levels and badges, reaction points and fairness rules, maker points and titles, portal cards, top makers boards, certificates and notices, statistics.
5. **PL-d:** project → lesson draft, translations, statistics into impact reporting, kit link (switch off).

## 10. Acceptance criteria

- An under-18's project isn't public until a parent approves and a reviewer publishes it; it shows a nickname and (unless hidden) the school.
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
