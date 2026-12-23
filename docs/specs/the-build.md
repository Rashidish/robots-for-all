# Spec: The Build by Robots For All (the newsletter as a magazine)

> **Version:** 0.19 · **Date:** 2026-12-23 · **Owner:** Rashid Ishmail · **Status:** Approved by the owner (2026-12-20, hand-off `the-build-design_v1.0.md` from RaF Marketing: "Please build The Build newsletter design"; v1.6 of the hand-off the same day: "use the attached claude/the-build-design_v1.6.md in place of v1.0")
> Builds on: the newsletter spec (`docs/specs/newsletter.md`, NL-0 to NL-11: issues, editor, two-person rule, Draft from this month, archive), the simulator worlds (`content/worlds`, `apps/web/src/code/world-draw.ts`), competitions results and leaderboards, the corporate identity (`docs/brand.md` §10, added from the hand-off's §6), CLAUDE.md §2, §7 and §10.
> Mock-up: the Design canvas "Newsletter mock-ups: The Build" (pages "The Build · teachers, parents and clubs" and "The Build · for learners (A5 flipbook)", February 2027 sample issue, special edition, sponsor slot, alerts, sign-up, unsubscribe, dark mode). Kept outside the repository; the build follows it.

---

## 1. Purpose

The monthly newsletter becomes **The Build**, in two editions, out on the 1st of each month:

- **The Build · teachers, parents and clubs** (the adult edition): the newsletter as built (NL-0 to NL-11): in the app, by email, on the archive page and as a short WhatsApp message. It gains a **Booklet to print**.
- **The Build · for learners**, which replaces the child edition: **Grades 3–12, in the app only** (Junior, Grades R–2, doesn't get it). It is a magazine of **8 A5 pages** read in our own flipbook, and it prints as a folded booklet.

Content is half the world and half us: local and global STEM news and other people's achievements, alongside our own lessons, missions and results. Robots are the characters; people appear only as illustrations.

## 2. Owner decisions (2026-12-20, hand-off §1)

1. Two editions, one issue a month, out on the 1st.
2. The learners' edition is a magazine (8 A5 pages, flipbook), not an app feed.
3. Every edition can be printed: a **Booklet to print** on every issue (adults, learners and, later, STEM Brief).
4. Levels are **Starter · Pro · Expert**, never grades, and the three names stay in English in every language, like badge names (owner, 2026-12-20).
5. "Learners who did it": a learner's **first name** appears only when **each parent opted in**; otherwise the item names the team and school. Outside stories use only what was publicly reported. No surnames, no photos of children.
6. Serif headlines (system Georgia, then Cambria, then Times New Roman) and the night palette, **in the newsletters only** (brand §10).
7. The parts masthead is approved: BUILD drawn from parts (a bolted B, a magnet U, a battery I, an L of wire and plug, a gear D), kept as `brand/newsletter/the-build-masthead.svg` (taken from the mock-up's cover).
8. The cover picture changes every month: a studio render of one of our builds on the night backdrop, from RaF Marketing.
9. Issues are filled automatically from our own facts; people write the words and a second person approves (two-person rule). AI writing stays off for The Build.

## 3. The learners' edition: 8 A5 pages

A5 is 148 × 210 mm, drawn at 560 × 792 (the mock-up's scale). Spreads 2–3, 4–5 and 6–7 face each other, so the cover story is always the centre spread (4–5).

| Page | Layout | Filled from |
|---|---|---|
| 1 · Cover | Monthly render full-bleed on the night backdrop; small white logo, "Free for every learner"; parts masthead; *by Robots For All* (serif italic) and a gold issue chip; COVER STORY kicker, serif cover line, italic deck; three teasers along the foot (WINNERS, BUILD, MEET) | Cover render and line (marketing); this month's robot; winners |
| 2 · Inside | "Inside" contents with petrol serif page numbers; the **From Robots For All** note (grey box, serif); **News in brief**: two columns of up to 4 items, each a place kicker, serif headline, one or two lines and *From: source, month* | The editor's note; child-safe news items |
| 3 · Learners who did it | Serif headline and italic standfirst; up to three stories with big serif numbers (gold, lilac, aqua), kicker, headline, two lines and a source line; the names rule in small print; **Meet a maker** strip (illustration, name, job, quote) | Achievement items; confirmed results; maker profile (marketing) |
| 4–5 · Cover story | An illustration across both pages; serif headline, italic standfirst, byline, two columns with a drop cap; numbered **How it works** steps matching numbered callouts in the picture; pull quote between gold rules; source line; *Try it →* lines | Cover story (marketing) |
| 6 · This month's robot | Labelled cut-out of the robot; three short articles, one per level (Starter, Pro, Expert), each with a level chip, headline, explanation and a *Did you know?* fact; one *Try it →* line | This month's robot (marketing); its lesson |
| 7 · Mission board | Four simulator missions (2 × 2): a picture of the world, level chip, 1–3 gears, title, story, a **record to beat**, *Play it → Simulator › world*; a gold strip with **Winners** (top 3) and **Coming up** (up to 4 dates) | Four published worlds picked in the editor; records from the leaderboard; confirmed results; events |
| 8 · Back cover | Night background: quiz (3 questions), **Spot the bug** (a 4-line program with one mistake), **Your turn** (send my build, a grown-up says yes), answers upside down, **Next month** teaser, stacked reverse logo, tagline, web address, © | Quiz, bug, teaser (marketing) |

Every page has the running head "The Build · Robots For All", the month, the page number and a 14 px section tab on the outer edge.

**No buttons on the page.** Every action is a petrol line: *Try it → Lessons › …*, *Play it → Simulator › …*. In the flipbook the whole story is the tap area and opens that page of the app; on paper the line still says where to go. **No outside links**: sources are named in text.

## 4. Requirements

| ID | Requirement |
|---|---|
| TB-1 | The learners' edition is a set of **fixed-slot templates** (the 8 pages above). The back office fills the slots; the layout never shrinks the type. |
| TB-2 | **Slot limits**, counted and warned in the editor and enforced at approval: News in brief headline ≤ 45 characters and body ≤ 110; Learners who did it headline ≤ 40 and body ≤ 130; robot articles ≤ 260 each and facts ≤ 60; mission stories ≤ 120; cover line ≤ 28; standfirsts ≤ 120; quiz questions ≤ 55 each. |
| TB-3 | **Empty slots close up**: a missing news item closes its column; with fewer than three "Learners who did it" stories, Meet a maker grows; with no outside events, Coming up lists only ours. No placeholder text is ever published. |
| TB-4 | **Draft from this month** fills our own facts: this month's robot and its lesson; the four missions the editor picks from **published worlds**, with level, gears and the leaderboard's record; confirmed public results (top 3, team nicknames); our events coming up. |
| TB-5 | **Marketing's fields per issue** in the editor: cover render and cover line; cover story text, standfirst, pull quote and How it works steps, with its illustration; three robot articles and facts, with the robot cut-out; maker profile and portrait; quiz (3 questions and answers); spot the bug (code and answer); next month teaser; the From Robots For All note. |
| TB-6 | **Child-safe items** for News in brief, Learners who did it and Coming up: typed in the editor now; filled from **intake cards marked child-safe** (NL-e, the content-flow hand-off): on Wider world a writer gives a child-safe item a learners' slot (News in brief or Learners who did it with a place, Coming up with the event's date), and the editor's **Add child-safe cards** fills the empty rows as written, for a person to shorten and check (TB-g, migration 0410). |
| TB-7 | **Checks that block approval**: a learner name without a recorded opt-in from each parent; an outside link (anything that isn't a path in our app); a picture marked as showing a face; a mission world that isn't published; a slot over its limit; a picture without alt text; a required slot empty with no close-up rule (cover, cover story, robot, back cover). Checked in the database, whoever saves. |
| TB-8 | **World pictures** are drawn at build time with `drawWorld()` from `content/worlds/<id>.json` (as SVG, for published worlds only), optionally with the trail (the pen for Art floor, the route for Dark tunnel). |
| TB-9 | **Pictures** (cover render, robot cut-out, cover story illustration, maker portrait) are stored with the issue as small images (JPEG, PNG or SVG; each one marked *no faces* or *shows a face*), served only from our own domain. The whole issue, pictures included, is under **1.5 MB**, and loads only when opened. |
| TB-10 | **The flipbook** at `/build/<yyyy-mm>/learners/`, for learner accounts: on a phone one page per screen with swipe; on a tablet or laptop two-page spreads with thumbnails and a **Class screen** button; reduced motion respected (no page-turn animation). |
| TB-11 | **Reading view**: tapping a story opens it in large type (18 px) with **A− A+**, **Next box** and **Read to me** (the device's own voice, highlighting the line being read). |
| TB-12 | **My magazines**: a shelf of every issue's cover, "N issues collected", slots for the issues to come; issues opened once stay readable offline. |
| TB-13 | **Booklet to print** for every edition: 8 A5 pages on 2 A4 sheets, both sides, flipped on the short edge (sheet 1: 8 \| 1 front, 2 \| 7 back; sheet 2: 6 \| 3 front, 4 \| 5 back), colour or black and white, plus a one-page **How to print and fold** sheet. The browser's print dialog saves it as PDF. |
| TB-14 | **The adult edition** stays as built (in-app page in light and dark mode, email at 680 px with the monthly render in the cover band, short WhatsApp), plus its Booklet to print. |
| TB-15 | Learners' edition rules: no outside links, no sponsor, no shop, no sign-up requests, no prices, no partner names without written permission; "micro:bit" as a word, never "LEGO"; only built features and published worlds. |
| TB-16 | Every text pair passes WCAG 2.2 AA (gold only with ink `#3B2E05`, or as numbers on the night backdrop at 20 px or more); system fonts only; Lucide icons only; the pages are real text, not pictures of text. |
| TB-17 | Two-person rule as built: then the issue publishes in the app on the 1st, and the booklet is made from the same pages. |
| TB-18 | **Screen readers** (hand-off §3c): each page is real HTML text, an `<article>` named "Page 3 of 8: Learners who did it", in the template's reading order; the cover line is the `h1`, sections `h2`, stories `h3`; running heads and folios are hidden from screen readers; the masthead is one picture named "The Build"; decorative stars, tabs and rules are hidden; code is `<pre><code>`; every picture's alt text is required (world pictures get theirs from the world: "The Dark tunnel world: …"); information is never in colour alone (level chips carry their words, gears read "Difficulty 2 of 3", the winner is "1st"); the upside-down quiz answers are for the eye only, and a **Show answers** disclosure gives them to screen readers after the questions. The flipbook's controls are labelled buttons, with arrow keys, Home and End, a polite "Page 4 of 8" announcement and focus on the new page's heading; a **text-only view** (the whole issue as one page, under 100 KB) is linked from the viewer's first focus stop; zoom to 200% or a large font opens the reading view. The page-order PDF is tagged (the browser's print to PDF from the text pages); the imposed booklet is marked for printing. Axe runs on every template and the viewer at 360 px and A5; TalkBack and NVDA checks are in the test plan. |
| TB-19 | **Dark mode** (hand-off §3d): the pages stay paper (never inverted), dimmed to 90% brightness in dark mode; the viewer's bars are night `#0A1630` in both modes; the reading view and text-only view follow the phone with the CI dark tokens (Read to me highlight `#3A3214`); the shelf is a night page in both modes; PDF and booklet always paper colours. The adult edition's sponsor logo sits on a white tile in dark mode. |
| TB-20 | **isiZulu and longer languages** (hand-off §3e): every template fits with its sample words 15% longer (an automatic test); the editor shows each page per language side by side with a **fit meter** per slot, checked by rendering; isiZulu guide limits are the English ones + 30%; between +15% and +30% whole optional items drop in a set order per page (2: the 4th news item; 3: the 3rd story, then the names note to one line; 4: the byline; 6: the standfirst; 7: record lines join the level line, then Coming up shows 3 dates), proposed by the editor and confirmed by a person; text is never cut and type never shrinks; words wider than their column are flagged (a soft hyphen or a shorter line); The Build, by Robots For All, Robots For All, micro:bit, world names and Starter · Pro · Expert stay in English; one edition per language with `lang`; Read to me hides when the device has no voice for the language. |
| TB-21 | **Special edition** (hand-off §2b, up to two a term): 4 A5 pages after a big event, out within 3 days: a cover with a gold SPECIAL EDITION band; the story with four big numbers, a team quote (nickname only) and the judges' notes as tips; the event's world drawn with `drawWorld()` and the winning run as a trail from the replay, with the full results table exactly as the public leaderboard (a hidden nickname shows as "Learner from <school>"); a back page with Your turn on the same world, every team thanked and the next challenge. One A4 sheet folded (front 4 \| 1, back 2 \| 3). Same checks as the monthly issue. |
| TB-22 | **Around the newsletters** (hand-off §3b, adult edition only): the sponsor slot as one bordered block after the content (a small *This issue is supported by* label, a logo at most 120 × 40, one line, an untracked link) behind its switch; **single alerts** (one urgent item with a deadline, at most two a month, to adults who ticked Alerts; email with a gold deadline chip and *Stop alerts* and *Unsubscribe from everything*; WhatsApp as one approved template with STOP and START); the sign-up page gains a separate *alerts* tick and *Send me The Build*, nothing ticked at first, then a **Check your email** page with *send it again*; the unsubscribe page says the address is kept only on the do-not-send list and offers *Choose sections instead* and *Subscribe again*. |

## 5. Technical notes

- **Where the issue lives.** The learners' edition is a new `learners` column on `newsletter_issues` (jsonb, one object per language), checked by the database (TB-2, TB-7), written by the existing editor's save and approved by the existing two-person rule. Pictures live in `newsletter_pictures` (data URLs, size-capped, each with its face mark), as sponsor logos and event branding do. Learner names are never typed: a "Learners who did it" item names learners by id, and the first names are looked up when the issue is read, only while each parent's opt-in holds (so a parent can take it back).
- **Rendering.** One set of Svelte page templates draws a page from the issue's slots, for the flipbook, the reading view, the booklet and the screenshots in tests. The serif stack and the night palette are tokens used only under the newsletter's own root (brand §10).
- **World pictures.** A build step runs `drawWorld()` against a small recording context that writes SVG, for each published world, into `/build/worlds/<id>.svg`.
- **Offline.** The flipbook page is in the service worker; an opened issue (its JSON and pictures) is kept on the device for the shelf.
- **Print.** The booklet is a print view imposed in CSS (`@page` A4 landscape), so no PDF library is needed.

## 6. Privacy and safety

- Children's first names only with each parent's recorded opt-in, behind a legal switch (`child_names_in_newsletter`, off until the lawyer's sign-off is recorded); with the switch off, or a parent not saying yes, the item shows only the team and school. One yes per child from each parent covers every issue (owner, 2026-12-20); a no takes the name out of every issue at once, because names are opened when the issue is read and never kept in it.
- No photos of children; every picture carries a face mark, and "shows a face" blocks approval.
- Nicknames as on the leaderboard. No outside links in the learners' edition (checked in the database).
- Reading is not tracked: no per-learner read records; the shelf lives on the device.

## 7. Work plan

- **TB-a**: this spec, brand §10, the queue, the cover render optimised.
- **TB-b**: the learners' edition in the database (slots, limits, checks), pictures, and the editor's fields and Draft from this month.
- **TB-c**: the eight page templates and the world pictures at build, with the parts masthead and the page structure for screen readers (TB-18), and the +15% fit test (TB-20).
- **TB-d1**: the flipbook and the My magazines shelf, offline once opened; dark mode (TB-19). Migration 0327 (`build_shelf`, `build_issue`), `apps/web/src/thebuild/reader.ts`, `Flipbook.svelte`, `Shelf.svelte`.
- **TB-d2**: the reading view (A− A+, Next box, Read to me) and the text-only view (`?view=text`, about 50 KB compressed). `stories.ts` (reading order), `reading.ts` (text size, voice, large font), `ReadingView.svelte`, `TextView.svelte`.
- **TB-e1**: the learners' Booklet to print (`?view=booklet`), the page-order print (`?view=pages`, A5, real text) and How to print and fold (`/build/how-to-print/`). `booklet.ts` (`impose`), `PrintView.svelte`; prints counted as kind `newsletter` (migration 0328), item `the-build-<yyyy-mm>[-special-<n>]-learners`.
- **TB-e2**: the adult edition's booklet at `/newsletter/<yyyy-mm>/?view=booklet&issue=<n>`: `paginate()` packs the measured blocks into A5 pages, `paddedPages()` adds the cover, back page and Notes pages; `AdultBooklet.svelte`.
- **TB-f**: names with each parent's opt-in (behind `child_names_in_newsletter`).
- **TB-g**: intake cards fill the child-safe slots (built 2026-12-23): `newsletter_wider` items carry `learners_slot`, `learners_place` and `learners_date` (only while child-safe; migration 0410), `newsletter_wider_slot` and `newsletter_wider_learners` (owner or communications); `fillFromCards()` in `packages/thebuild/src/form.ts` adds them oldest first to empty rows, never clipped and never twice; the source shows as words (the organisation, else the link's site name), never a link.
- **TB-i**: the special edition (TB-21): TB-i1 the format, checks and pages; TB-i2a the app and booklet; TB-i2b the editor and leaderboard results; TB-i2c the replay trail.
- **TB-j**: the fit meter, the drop order and long-word flags in the editor (TB-20).
- **TB-k**: around the newsletters: sponsor block, single alerts, sign-up and unsubscribe changes (TB-22).

## 8. Acceptance criteria

- [ ] An issue with every slot filled renders as the mock-up's 8 pages at A5 and at 360 px.
- [ ] Each limit, each close-up rule and each blocking check has a test.
- [ ] A world that isn't published can't be picked or approved; the world pictures come from `drawWorld()`.
- [ ] The flipbook works on a phone, a tablet and a laptop, offline once opened, with reduced motion respected.
- [ ] The booklet prints in the order of TB-13 (checked in a test of the imposition).
- [ ] An issue with pictures is under 1.5 MB.
- [ ] Axe finds no WCAG 2.2 AA problem on the flipbook, the reading view and the shelf.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-20 | First version, from RaF Marketing's hand-off `the-build-design_v1.0.md` (owner's request to build it) (Claude Code) |
| 0.2 | 2026-12-20 | TB-b built: migration 0326, `packages/thebuild` (slots, limits, close-up, checks, editor form, Draft from this month), Communications → The Build; mission records name a team and school only, never a learner's nickname (Claude Code) |
| 0.3 | 2026-12-20 | Hand-off v1.6: tighter English limits (Learners who did it 130, robot articles 260, mission stories 120); Starter · Pro · Expert untranslated; the parts masthead approved; alt text required (TB-7); TB-18 screen readers, TB-19 dark mode, TB-20 isiZulu, TB-21 special edition, TB-22 around the newsletters; TB-c built (Claude Code) |
| 0.7 | 2026-12-20 | TB-e2 built (Claude Code): the adult edition's Booklet to print |
| 0.8 | 2026-12-20 | TB-i1 built (Claude Code): the special edition's format, checks and four page templates; the back page thanks every team in a plain line (no badge for taking part yet) |
| 0.9 | 2026-12-20 | TB-i2a built (Claude Code): the special edition in the flipbook, shelf, reading and text views and the one-sheet booklet |
| 0.10 | 2026-12-20 | TB-i2b built (Claude Code): the special edition's editor, Draft from the competition and the leaderboard match at approval (migration 0330); results name a team, otherwise "Learner from <school>" (TB-3); the trail from the replay is TB-i2c |
| 0.11 | 2026-12-20 | TB-i2c built (Claude Code): Draft from the competition replays the winner's recorded calls on the world (migration 0331) and keeps the path, at most 400 points, as page 3's trail; none on a tie for first |
| 0.12 | 2026-12-20 | TB-j1 built (Claude Code): guide limits + 30% in other languages, the drop order estimated by characters and confirmed in the editor, long words flagged, isiZulu fixed strings; the fit meter by rendering is TB-j2 |
| 0.13 | 2026-12-20 | TB-j2 built (Claude Code): the fit check by rendering at `/build/fit/` on the drafts site, opened from the editor with the editions in the link's fragment; pages side by side per language, a meter per page, words over the foot and words wider than their column |
| 0.14 | 2026-12-20 | TB-k1 built (Claude Code): the sponsor block after the content with label, logo from `/sponsors/` and untracked link, one per language (migration 0332), on News, the archive, the adult booklet and the email |
| 0.15 | 2026-12-20 | TB-k2 built (Claude Code): *Send me The Build* and *Alerts* as separate ticks (alerts alone need no section), Check your email page with *Send it again*, the unsubscribe page's do-not-send line with *Choose sections instead* and *Subscribe again*; opt-in wording 0.2 for the lawyer (migration 0333) |
| 0.16 | 2026-12-20 | TB-k3 built (Claude Code): single alerts by email (migration 0334): written and approved by two different people in the back office, at most two a month (Johannesburg calendar month), only to confirmed subscribers who ticked Alerts and only while the deadline has not passed; *Stop alerts* turns alerts off (and leaves the list for alerts-only subscribers); the deadline chip is a bracketed line in the plain-text email; WhatsApp alerts wait for an approved Meta template |
| 0.17 | 2026-12-20 | Owner ("Onces is ok"): one standing yes per child from each parent covers every issue. TB-f1 built (Claude Code): the `child_names_in_newsletter` switch (off), each parent's yes on the account page, a name only when every linked parent said yes, the approval check from the database (migration 0335) |
| 0.18 | 2026-12-20 | TB-f2 built (Claude Code): the editor names up to three learners per story from those every parent said yes to; the certificate service opens the first names while an issue is read (`POST /cert/build-names`), never kept in the issue or on the device; the approval check allows them and blocks anyone else (migration 0336) |
| 0.6 | 2026-12-20 | TB-e split into TB-e1 (learners' booklet, page order, How to print and fold; built by Claude Code) and TB-e2 (adult edition booklet) |
| 0.5 | 2026-12-20 | TB-d2 built (Claude Code): reading view and text-only view |
| 0.4 | 2026-12-20 | TB-d split into TB-d1 (flipbook, shelf, offline, built by Claude Code) and TB-d2 (reading view, text-only view) |
| 0.19 | 2026-12-23 | TB-g built (Claude Code): Wider world items marked child-safe name a learners' slot (News in brief, Learners who did it, Coming up); *Add child-safe cards* in the editor fills empty rows from them (migration 0410) |
