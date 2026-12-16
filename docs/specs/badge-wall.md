# Spec: Badge wall (a learner's wall and a class wall)

> **Version:** 0.6 · **Date:** 2026-12-15 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-13, planning chat)
> Builds on: badges (M5 §4.4, `content/badges`, `packages/badges`), certificates (M5 §4.6), *My page* (`/me/`), the teacher's console, parent badges (parent engagement), modules (`docs/specs/modules.md`).

## 1. Purpose

Owner (2026-12-13): *"A wall of one learner's or one class's badges, to show off."* Badges are earned already (fully automated, M5 FR-19a) and listed on *My page*; the wall makes them something to be proud of: on the learner's phone, on the classroom projector, on a printed poster, and for the parent.

## 2. User journeys

- **Learner (Grade 3+):** opens *My page* → *My badge wall*: every badge earned, big, with the date; the next badges they can earn shown as outlines with what to do; taps a badge to see what it was for.
- **Junior learner (Grades R–2):** the same wall in pictures only, with each badge's name read aloud.
- **Parent:** sees the child's wall in their account and can save it as a picture or print an A4 poster.
- **Teacher:** opens the class → *Class badge wall* → shows it on the projector or prints an A3/A4 poster for the classroom.

## 3. Requirements

| ID | Requirement |
|---|---|
| BW-1 | **Learner's wall** on *My page*: every badge earned (artwork, name, date), newest first or grouped by phase; badges earned since the last visit glow once. |
| BW-2 | **Next badges** as grey outlines (at most 6), each with its rule in plain words (*Finish 3 more Phase 1 lessons*). Tapping one opens the lesson that leads to it. |
| BW-3 | **Junior wall**: pictures only, each badge's name spoken (the device's voice, as Junior picture blocks), large tap targets, no reading needed. |
| BW-4 | **Parent view**: the child's wall in the parent's account, with *Save as picture* and *Print poster* (A4, the child's certificate name or nickname as the parent chooses, our branding or the foundation's under FO-4). Made on the device. |
| BW-5 | **Class wall** in the teacher's console: each badge the class has earned, with how many learners earned it, and the class total this term. **Nicknames are off by default**; the teacher can show them (nicknames only, never full names). |
| BW-6 | **Projector mode**: full screen, large, high contrast, readable from the back of a classroom; no learner data beyond BW-5. |
| BW-7 | **Class poster**: A4 or A3 print of the class wall (badge counts, class name, date, nicknames only if the teacher switched them on). Counted in paper use like other prints. |
| BW-8 | **No ranking**: walls never order or compare learners, show who has *not* earned a badge, or show leaderboards. Celebrating the class together, not competing. |
| BW-9 | **Never public**: walls are seen only by the learner, their parent and their teacher (and the organisation's admin for the class wall). No public link, no sharing to social media from the child's account. The parent's own public badge page (parent engagement) is separate and unchanged. |
| BW-10 | **Low data and offline**: badge artwork is the SVG already cached with the badges; the wall works offline from the last sync and adds new badges at the next connection; under 30 KB extra compressed. |
| BW-11 | **Module**: a sub-switch *Badge wall* under the badges module (modules §5.8), with *Class wall* and *Posters* as their own sub-switches; an organisation's admin or a teacher can switch the class wall off for a class. |
| BW-12 | **Words and access**: every string through i18n; WCAG 2.2 AA; each badge has its name and date as text for screen readers. |

## 4. Threat notes

- **Showing off one child against another:** BW-8 forbids ranking and "not yet" lists; nicknames off by default on the class wall.
- **A child's wall leaking out:** BW-9, no public link; posters are printed on the device, not stored by us.
- **Full names:** never on the wall or the class poster; the child's own A4 poster uses the certificate name only if the parent chooses (the name is decrypted on the device as certificates are, M5 §4.5).

## 5. Acceptance criteria

1. A learner with 5 badges sees all 5 with dates, and up to 6 next badges as outlines that open the right lesson.
2. A Junior learner hears each badge's name when tapped.
3. A parent saves the wall as a picture and prints an A4 poster, offline too.
4. A teacher's class wall shows counts per badge with no nicknames until switched on, never anyone's absence of a badge, and prints as an A3 poster.
5. No URL shows a wall to someone signed out or outside the class.
6. Switching *Class wall* off for a class hides it in the console; the learners' own walls stay.

## 6. Work plan (queued in `docs/next.md`)

- **BW-a** learner's wall, next badges, Junior wall (BW-1 to BW-3, BW-10, BW-12).
- **BW-b** parent view, picture and poster (BW-4).
- **BW-c** class wall, projector mode, class poster, switches (BW-5 to BW-9, BW-11).

## 7. Build notes

- **BW-a (2026-12-14):** *My badge wall* replaces the plain badge list on *My page* (`apps/web/src/components/BadgeWall.svelte`, logic in `apps/web/src/learner/badge-wall.ts`). What is still to do comes from the same rules the certificate service awards by (`stillToDo` and `lessonResults`, now shared in `packages/badges`), read from the learner's own answer sheet records; each next badge opens the first lesson that would count. Junior is Grades R–2 from the learner's grade. The awards, grade and records are kept on the phone per learner, and the service worker keeps `/badges.json` and the badge pictures (fresh when online, the saved copy offline). Junior lessons record no answer sheets, so the Junior wall shows earned badges only, with no next badges.
- **BW-b1 (2026-12-14):** the parent sees the child's wall on the account page under the child's *Progress* (`ParentBadgeWall.svelte`). *Save as picture* draws a PNG on the phone (`apps/web/src/account/badge-picture.ts`); *Print poster* prints an A4 poster from the phone. Both use the nickname. The certificate-name poster (BW-b2) has to come from the certificate service, the only holder of the name key (ADR-0015), so it will be a PDF made there, online only, rather than "made on the device". The parent's poster isn't counted in paper use: BW-7 counts the class poster only.
- **BW-c1 (2026-12-14):** the class wall sits in the class's *Progress* in the teacher's console (`ClassBadgeWall.svelte`, logic in `apps/web/src/account/class-wall.ts`), worked out on the teacher's phone from the class's badge awards, which staff could already read. Badges are listed in the order the class first earned them, never by count; with nicknames on, each badge lists the learners who earned it A to Z and nobody else. The term is the calendar quarter, as the database's `term_of`. *Show on a projector* asks for full screen and falls back to a large page view where the phone has none. The poster prints A4 or A3 from the phone (a named page for A3). The class switch is `classes.badge_wall_off` with `set_class_badge_wall` (migration 0205), for the class's teachers and coaches or the organisation's admin; learners' own walls are unaffected. The module sub-switches and counting the poster in paper use are BW-c2.
- **BW-c2 (2026-12-14):** the site switches `badge_wall`, `class_wall` and `posters` (on) are sub-switches of the certificates module (`subFeatures` in `packages/modules`, `SUB_SWITCHES` and `module_subs`, migration 0206). The page carries each as a data attribute (`apps/web/src/account/badge-switches.ts`). With *Badge wall* off, *My page* lists earned badges plainly (no glow, no next badges) and the parent's child wall is hidden; with *Class wall* off, the class wall is hidden; with *Posters* off, the picture and poster buttons are hidden. A printed poster (a child's or a class's) is an anonymous print of the new kind `badge_poster`, items `badge-wall` and `class-badge-wall`: an A4 poster counts one sheet, an A3 poster two (`apps/web/src/account/poster-count.ts`). Saving a picture is not a print and is not counted.
- **BW-b2 (2026-12-15):** the parent's child wall has a third button, *Poster with the certificate name (PDF)*, online only. The page sends the child's award ids (newest 60) to `POST /cert/badge-poster` (`apps/cert/src/poster.ts`); the certificate service checks each one with `certificates_for`, as for a certificate, refuses a mix of children, decrypts the certificate name in memory and draws an A4 PDF (`drawPoster` in `apps/cert/src/pdf.ts`): the title *Badges earned by <name>* (a blank line to write on when there is no name or no consent b), the newest 20 badges in a 4-column grid with names and dates, *and N more* for the rest, and the issuing label at the foot. The PDF is sent no-store with a file name without the name, and never kept; the page never shows the name. It isn't counted in paper use, as the service can't know whether it is printed. The poster follows the *Posters* sub-switch with the other two buttons. Foundation logos and colours (FO-4) are not on certificates yet; the poster will take them when certificates do.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-13 | First draft from the planning chat (owner, 2026-12-13) |
| 0.2 | 2026-12-14 | BW-a built: build notes (§7) |
| 0.3 | 2026-12-14 | BW-b1 built; BW-b2 (certificate name) from the certificate service |
| 0.4 | 2026-12-14 | BW-c1 built; BW-c2 (sub-switches, paper use) next |
| 0.5 | 2026-12-14 | BW-c2 built |
| 0.6 | 2026-12-15 | BW-b2 built: the poster with the certificate name, a PDF from the certificate service |
