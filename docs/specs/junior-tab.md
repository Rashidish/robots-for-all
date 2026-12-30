# Spec: The Junior tab — all Junior content in one place

> **Version:** 0.13 · **Date:** 2026-12-30 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-16, planning chat)
> Builds on: Junior (`docs/specs/junior.md`), Junior stories, Cyber (Book 1 picture story), Machines and Robot parts next (Junior part cards), Voice (`docs/specs/voice.md`), How-to guides (`docs/specs/guides.md`, picture guides), M5 sign-in (QR card and picture PIN).
> **Built:** JR-DOOR (2026-12-29): JT-13 to JT-15. The picture door (`components/JuniorDoor.astro`) is a gold tile with Mpho's face (`/junior/mpho.svg`, a placeholder until RaF Marketing's art, nuggets NG-20) and a play triangle drawn in CSS, on both home pages and the Lessons page; it uses the Junior tiles' tap logic (`junior/tap-tiles.ts`). The menu sheet lists *Junior (Grades R–2)* first as a gold chip with Mpho's face and *Nuggets* after the AI Lab. The child stays in Junior (`junior/stay.ts`): a Junior screen notes it on the phone (`rfa-junior-stay`, nothing sent), and any other page then goes back to the Junior home, except Junior's own pages under `/junior/` (the grown-ups' corner too), Junior lessons (`j-…`, with their hand-in pages) and the sign-in pages (`/account/`, `/class/`, `/me/`) that the try gate sends grown-ups to. *Leave the Junior tab* behind the frame's gate and a new *Leave Junior on this phone* in the grown-ups' corner forget it. Everything hides with the `junior` switch.

## 1. Purpose

Junior content (Grades R–2) is spread across other tabs today: picture blocks under Code, the Book 1 picture story under Cyber, part cards under Machines and recipes, phase 0 lessons in the lessons list. Children who can't read can't find it, and teachers and parents have to hunt. **Junior gets its own tab beside the others, and every Junior item lives there only.**

## 2. Owner decisions (2026-12-16)

- **A Junior tab on the home page,** like the other tabs, so parents and teachers go straight to it.
- **Junior content only in the Junior tab:** no Junior items or links inside other tabs or pages.
- **Picture-first and spoken,** because the children can't read yet.

## 3. Requirements

| ID | Requirement |
|---|---|
| JT-1 | **The tab:** *Junior* sits on the home page with the other tabs (Lessons, Code, Simulate, Machines, Electronics, Cyber, Compete, Together, Badges), with its own picture icon from the brand icon set, at `/junior/`. Everyone sees it; nobody needs to sign in to open it. |
| JT-2 | **Only here:** every Junior item is shown in the Junior tab and nowhere else: phase 0 lessons, Junior missions and the picture-block editor (at `/junior/code/`; the old `/code/junior/` addresses redirect, JT-a2), Junior stories and Retell, the Cyber Book 1 picture story, Junior part cards, Junior badges and the Junior picture check. Other tabs, lesson lists, search, *Next lesson* links and topic pages no longer list or link to them. A build check fails if a page outside `/junior/` links to a Junior item. |
| JT-3 | **One source:** content stays where it is stored today (`content/lessons` phase 0, `content/junior`, `content/cyber`, the Junior part cards); each item is marked Junior once, and the Junior tab is built from those marks. Nothing is copied. |
| JT-4 | **Junior home:** six big picture tiles, each speaking its name when tapped and opening on a second tap (or a long press): **Code** (picture blocks and missions), **Stories**, **Build** (cardboard picture lessons), **Parts** (picture part cards), **Stay safe** (the *Stop! Think! Ask!* picture story), **My badges**, and **Teach the computer** (Junior AI, `docs/specs/ai-lab.md` AI-23) when the AI Lab is on too. No text menus or text links. |
| JT-5 | **Spoken and shown:** every Junior screen reads its prompt aloud on arrival (Voice; the phone's voice until a reviewed file exists), with a *Say it again* button; picture guides (guides GD-6) show what to tap. Text appears only as a small caption for adults. |
| JT-6 | **Always a way home:** one big Home button in the same corner on every Junior screen, back to the Junior home. A child can't leave the Junior tab from inside it: going to another tab needs a grown-up gate (a parent's or teacher's sign-in, or for a signed-out device a simple *ask a grown-up* hold-to-open). |
| JT-7 | **Sign-in lands here:** a learner in Grade R, 1 or 2 signs in with their **two pictures and four number tiles, then the picture PIN** (access and profile AP-12; no card, no reading) and lands on the Junior home, not the general home page. A teacher can set a class to land on Junior; a parent can set it for a child. Signed out, the Junior tab gives the first 5 of each tile (AP-1). |
| JT-8 | **Grown-ups' corner:** inside the Junior tab, a small *For grown-ups* button (behind the same gate) gives teachers and parents the lesson list by grade, teacher notes, the printable picture mission sheets, CAPS codes, the Junior picture check and class progress, all for Junior only. |
| JT-9 | **The guide character:** one friendly character, **Bona**, Mpho's bird friend (owner, 2026-12-30; the meerkat lookout was the earlier suggestion), points and speaks on every Junior screen, so the tab has one face and one voice. Drawn as SVG paths without words. |
| JT-10 | **Safe by design:** no AI helper, community library, chat, newsletter or outside links inside the Junior tab; Build together only with the teacher's switch as today. |
| JT-11 | **Offline and light:** the Junior home and its tiles cache after first visit; pictures as SVG; audio only when tapped or saved. |
| JT-12 | **Module switch:** Junior is a module with a platform switch and per-organisation switches; with it off, the tab is hidden and Junior items stay hidden everywhere (JT-2 still holds). |
| JT-13 | **The picture door** (owner, 2026-12-28): a child who can't read finds Junior without words. A large tile with Mpho's face and a play triangle, **no words on it**, on the home page and the Lessons page, opens `/junior/`. It says *Junior* aloud on the first tap and opens on the second (as the Junior tiles do), long press or Enter opens it, and screen readers hear "Junior, for Grades R to 2". Shown only where Junior is switched on (JT-12). On the visitor Home it sits under the tool cards (owner, 2026-12-29). |
| JT-14 | **Junior in the menu, in gold** (owner, 2026-12-28): the menu lists **Junior (Grades R–2)** first, as a gold chip: background sunflower gold `#F7C11A`, text `#3B2E05` (the CI's only contrast pair for gold; gold text on white fails WCAG AA), with Mpho's face as its icon, for the grown-ups who set it up. **Nuggets** joins the menu as a plain item. Both follow their switches (`junior`, `nuggets`). |
| JT-15 | **The child stays in Junior** (owner, 2026-12-28): once a phone opens Junior, from the door, the menu or a Junior sign-in, Home goes to the Junior home and leaving Junior needs the *Ask a grown-up* gate (JT-8); a grown-up's *Leave Junior* in the corner turns it off for that phone. |

## 4. Threat notes

A child wandering into adult pages (the grown-up gate, JT-6); a Junior item still linked from another page (the build check, JT-2); counts about very young children (impact reporting rules: groups of 10+, nothing per child).

## 5. Acceptance criteria

1. The home page shows a Junior tab beside the others; opening it shows six picture tiles and speaks.
2. No lesson list, topic page, search result or *Next lesson* link outside `/junior/` shows a Junior item; the build check proves it.
3. `/code/junior/` redirects to `/junior/code/`.
4. A Grade 1 learner who signs in with a QR card lands on the Junior home.
5. From any Junior screen, Home is one tap; leaving the tab needs the grown-up gate.
6. A teacher finds the Grade R lesson list and picture mission sheets under *For grown-ups*.
7. People check (test plan): three or four Grade R–2 children use it without help and can always get back Home.

## 6. Work plan (queued in `docs/next.md`)

- JT-a: the tab, the Junior home with six picture tiles, moving the picture-block editor, Junior items gathered from their marks (JT-1, JT-3, JT-4, JT-11, JT-12).
- JT-b: Junior items removed from every other tab and page, with the build check (JT-2).
- JT-c: spoken screens, Home button and grown-up gate, sign-in landing, grown-ups' corner (JT-5 to JT-8, JT-10).
- JT-d *(built)*: Bona as the guide character (JT-9; owner, 2026-12-30).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.13 | 2026-12-30 | JT-d built: Bona is on *Say it again* in the frame of every Junior screen, comes in with the shared entrance once a session (CHAR-ENT, place `jbona`) and bobs while the screen's prompt is said (not under reduce motion); in the picture guide she stands by the pointing finger, on the side with more room. Her picture is our own art without words, hidden from screen readers; the button keeps its caption |
| 0.12 | 2026-12-30 | JT-9 (owner): the guide is Bona, Mpho's bird friend, so Junior, Nuggets and the editor share one cast |
| 0.11 | 2026-12-28 | JT-13 to JT-15 (owner): the picture door on Home and Lessons, Junior first in the menu as a gold chip with dark text, Nuggets in the menu, the child stays in Junior behind the grown-up gate |
| 0.10 | 2026-12-19 | The Build tile has learn your way's pair (LW-5): *Grade R–2* by grade or *Ages 5–8* with no grade, the same choice as the Lessons page (Claude Code) |
| 0.9 | 2026-12-19 | JT-4: a seventh tile, *Teach the computer* (Junior AI, AI Lab AI-23), shown when the AI Lab is on too (Claude Code) |
| 0.8 | 2026-12-18 | JT-c3a built: sign-in lands on the Junior home for Grades R–2, a class its teacher set to Junior, or a child their parent set (migration 0274); offline, the learner's own home page. JT-c3 split into c3a and c3b (the gate becomes a grown-up's sign-in) |
| 0.7 | 2026-12-17 | JT-c2 built: the grown-ups' corner behind the gate (the teacher's page, now with the Junior lessons by grade and their CAPS codes); the editor's arrow cards, pairs guide and teacher link move behind the gate; Junior lesson pages have the Junior frame |
| 0.6 | 2026-12-17 | JT-c1 built: the Junior frame on every Junior screen (Home, Say it again, For grown-ups held for 2 seconds), no back links or bottom menu, no helper on Junior lessons; JT-c split into c1 to c3 |
| 0.5 | 2026-12-17 | JT-b built: Junior lessons out of the lessons list (with its CAPS code filter), the code editor links to the tab's home, and a build check in CI; a Junior lesson's Try at home page counts as part of the lesson |
| 0.4 | 2026-12-17 | JT-a2 built: the editor at `/junior/code/`, stories at `/junior/stories/`, part cards at `/junior/parts/`, the teacher's page at `/junior/teacher/`; `/code/junior/…` redirects (301) |
| 0.3 | 2026-12-17 | JT-a1 built: the tab and home at `/junior/` (tiles say their name on the first tap, open on the second, a long press or Enter); the pages under `/code/junior/` move in JT-a2 |
| 0.2 | 2026-12-16 | JT-7: Junior sign-in by two pictures and four number tiles plus the picture PIN; signed out, the first 5 of each tile (access and profile spec) |
| 0.1 | 2026-12-16 | First draft from the planning chat (owner, 2026-12-16) |
