# The Build by Robots For All: design and hand-off (adults and learners)

> **Version:** 1.0 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (Cardboard to Innovation renders chat)
> **Answers:** `claude/newsletter-design-brief_v1.1.md` (adult and child editions) and fits `claude/newsletter-content-flow_v1.0.md` (sources, intake cards, editor, two-person rule).
> **Goes with:** `claude/stem-brief_v1.0.md` (same flipbook viewer, same monthly render).
> **In the repo:** this folder holds the mock-up (`the-build-mock-up.html`, one file), the February 2027 cover render (`cover-2027-02.jpg`, 1120 × 1584) and robot cut-out (`robot-cutout-2027-02.jpg`, 570 × 495), copied from the project doc `claude/the-build-design_v1.0.md` by the planning chat on 2026-12-20. Owner decisions are recorded in `docs/specs/newsletter.md` v0.14 (NL-28 to NL-38) and `docs/brand.md` v1.25.
> **Mock-up:** "Newsletter mock-ups: The Build" (Design canvas): https://claude.ai/artifact/EUJ1X9ezJRfh2e8pV5FCV7. Page "The Build · teachers, parents and clubs" holds the adult edition; page "The Build · for learners (A5 flipbook)" holds the learners' edition. Also attached as `The Build mock-up.html` (one file).
> **CI:** `docs/brand.md` (v1.22) plus the changes in §6. © 2026 Rashid Ishmail.

## 1. Owner decisions (2026-12-20)

1. **Two editions of The Build, one issue a month** (out on the 1st):
   - **The Build · teachers, parents and clubs** (the adult edition): in the app, email, archive page and short WhatsApp, as built (NL-0 to NL-11).
   - **The Build · for learners** (replaces the child edition): **Grades 3–12**, in the app only. Junior (Grades R–2) does not get it.
2. **The learners' edition is a magazine, not an app feed.** It has 8 **A5 pages**, read in our own **flipbook** (the STEM Brief viewer), and it prints as a booklet.
3. **Every edition can be printed** (adults, learners and STEM Brief): a "Booklet to print" PDF on every issue.
4. **Levels are Starter · Pro · Expert**, never grades. The app suggests a level from progress, never from grade.
5. **Content is half world, half us.** It blends local and global STEM news and other people's achievements with our own lessons, missions and results.
6. **"Learners who did it":** a learner's name (first name only) appears only when **each parent opted in**. Otherwise the item names the team and school. Outside stories use only what was publicly reported. No surnames, no photos of children.
7. **Robots are the characters.** People appear only as illustrations.
8. **Brand on every page:** the logo and "by Robots For All" on the cover, a running head "The Build · Robots For All", the "From Robots For All" note, and a fully branded back cover.
9. **Serif headlines approved:** system Georgia, then Cambria, then Times New Roman. No web font, so no extra data.
10. **The parts masthead is approved.** The word BUILD is drawn from parts: a bolted B, a magnet U, a battery I, an L made of wire and plug, and a gear D.
11. **The cover picture changes every month**, in the same style: a studio render of one of our own builds on the night backdrop. RaF Marketing supplies it.
12. **Issues are assembled automatically** in the back office from the news feed and our own facts (§4). A person writes the words and a second person approves (two-person rule). AI writing stays off (owner, 2026-12-20).

## 2. The learners' edition: 8 A5 pages

Page size A5 (148 × 210 mm; 560 × 792 at the mock-up's scale). Spreads 2–3, 4–5 and 6–7 face each other in the flipbook and in the folded booklet, so the **cover story is always the centre spread (4–5)**.

| Page | Layout | Fed by |
|---|---|---|
| **1 · Cover** | Full-bleed monthly render on the night backdrop; small white logo and "Free for every learner" at the top; parts masthead; *by Robots For All* (serif italic) with a gold issue chip; COVER STORY kicker, serif cover line (about 50 px) and a one-line italic deck; three teasers along the foot (WINNERS, BUILD, MEET) | Cover render (marketing); cover story card; this month's robot; winners |
| **2 · Inside** | Serif "Inside" contents with page numbers in petrol serif; "From Robots For All" note (grey 50 box, serif); **News in brief**, two columns of 4 items, each with a place kicker, serif headline, one or two lines and *From: source, month* | Intake cards marked *child-safe* (In the news); the editor's note |
| **3 · Learners who did it** | Serif headline and italic standfirst; three stories under rules, each with a large serif number (gold, lilac, aqua), a kicker, a serif headline, 2 lines and a source line; the names rule in small print; **Meet a maker** strip (illustration, name, job, quote) | Intake cards (*From our community*, outside achievements); event results; maker profile (marketing) |
| **4–5 · Cover story spread** | Illustration across both pages (top half); serif headline, italic standfirst, byline, two columns with a drop cap; numbered "How it works" steps tied to numbered callouts in the picture; pull quote between gold rules; source line; "Try it →" lines to lessons and lab | Cover story card (marketing writes it from the intake card); illustration or render (marketing) |
| **6 · This month's robot** | Labelled cut-out of the robot beside the serif headline; **three short articles, one per level** (Starter, Pro, Expert), each with a level chip, serif headline, 4–6 lines of explanation and a *Did you know?* fact in a side column; one "Try it →" line to the lesson | This month's robot (marketing); the lesson link |
| **7 · Mission board** | Four simulator missions in a 2 × 2 grid. Each has a picture of the world (drawn by the app's own `drawWorld`), a level chip, a 1–3 gear rating, a serif mission title, a story, a **record to beat** and "Play it → Simulator › world". A gold strip shows **Winners** (top 3) and **Coming up** (4 dates) | Missions picked in the editor from published worlds; records from the leaderboard; results and events (automatic) |
| **8 · Back cover** | Same night background as the cover (no white blocks): quiz with gold serif numbers and rules; **Spot the bug** (a 4-line program with one mistake); **Your turn** (send my build, a grown-up says yes); answers upside down; **Next month** teaser; stacked reverse logo, tagline, web address, © | Quiz and bug (marketing, per issue); next month teaser |

**No buttons on the page.** Every action is a line in petrol: *Try it → Lessons › …*, *Play it → Simulator › …*. In the flipbook the whole story is the tap area and opens that page of our app. On paper the line still tells the reader where to go. **No outside links** in the learners' edition; sources are named in text.

## 3. The flipbook, the shelf and print

- **Viewer:** the STEM Brief viewer, at `/build/<yyyy-mm>/learners/`, for learner accounts:
  - phone: one page per screen, swipe to turn;
  - tablet and laptop: two-page spreads with page thumbnails;
  - **Class screen** button for projectors;
  - reduced motion respected (no page-turn animation).
- **Tap any box to read it big:** on a phone a whole A5 page is too small to read (body text about 9 px). Tapping a story opens a **reading view** in large type (18 px), with **A− A+**, **Next box**, and **Read to me**, which highlights each line as it is read.
- **My magazines:** a shelf of every issue's cover, with "1 issue collected" and slots for issues still to come. Issues stay readable offline once opened.
- **Booklet to print** (every edition): 8 A5 pages imposed on 2 A4 sheets, printed on both sides and flipped on the short edge:
  - sheet 1: pages 8 | 1 on the front, 2 | 7 on the back;
  - sheet 2: pages 6 | 3 on the front, 4 | 5 on the back.

  A one-page "How to print and fold" sheet goes with it. Colour or black and white.
- **Adult edition:** unchanged from the mock-up page "The Build · teachers, parents and clubs":
  - email at 680 px with the monthly render in the cover band;
  - the in-app page, in light and dark mode;
  - the short WhatsApp version;
  - **plus** "Booklet to print".

## 4. How the automation fills it (with `newsletter-content-flow_v1.0.md`)

The layouts are **templates with fixed slots**. The back office fills them; people write the words.

1. **Sources → intake cards** (⏳ NL-e):
   - the news feed, watched pages and uploads become cards;
   - an editor marks a card **child-safe** and picks a learners' slot: *News in brief*, *Learners who did it*, *Cover story*, *Coming up*.
2. **Draft from this month** fills our own facts:
   - this month's robot and its lesson;
   - missions: the four published worlds the editor picks, each with its level, gears and the leaderboard's record;
   - confirmed public results (top 3, team nicknames);
   - events coming up (ours and other people's, from cards).
3. **Marketing's per-issue inputs** (form fields in the editor):
   - cover render and cover line;
   - cover story text, pull quote and "How it works" steps;
   - three robot articles and facts;
   - maker profile;
   - quiz (3 questions and answers) and spot the bug (code plus answer);
   - next month teaser;
   - the "From Robots For All" note.
4. **Slot limits** (the editor counts and warns; the layout never shrinks the type):

   | Slot | Limit |
   |---|---|
   | News in brief | headline ≤ 45 characters; body ≤ 110 |
   | Learners who did it | headline ≤ 40; body ≤ 160 |
   | Robot articles | body ≤ 300 each; facts ≤ 60 |
   | Mission stories | ≤ 150 |
   | Cover line | ≤ 28 |
   | Standfirst | ≤ 120 |
   | Quiz questions | ≤ 55 each |

5. **Empty slots:**
   - a missing news item closes up the column;
   - with fewer than three "Learners who did it" stories, the Meet a maker strip grows;
   - with no outside events, Coming up lists only ours.

   No placeholder text is ever published.
6. **Checks before approval** (block the approve button):
   - a learner name without a recorded parent opt-in;
   - an outside link in the learners' edition;
   - a picture marked as showing a face;
   - a world that is not published;
   - a slot over its limit.
7. **Two-person rule as built.** Then the issue publishes in the app on the 1st, and the PDF and booklet are made from the same pages.

## 5. Assets

- **Monthly cover render** (RaF Marketing): a studio render, 1120 × 1584 or larger, night backdrop. February 2027 is the cardboard patrol robot.
- **Robot cut-out** for page 6 (RaF Marketing): the same build on a white backdrop.
- **Simulator world pictures:** draw them at build time with `apps/web/src/code/world-draw.ts` `drawWorld()` from `content/worlds/<id>.json`. The mock-up did exactly this. Optionally add a trail: the pen for Art floor, the route for Dark tunnel.
- **Illustrations:** the cover story picture (flat night scene, numbered callouts) and maker portraits are per-issue SVG from marketing. People appear only as illustrations.
- **Logos:** `brand/logo/RFA_logo_horizontal_reverse_no-tagline.svg` (cover, viewer), `RFA_logo_stacked_reverse_no-tagline.svg` (back cover).
- **Masthead:** the parts masthead SVG from the mock-up becomes `brand/newsletter/the-build-masthead.svg` (white with gold details).

## 6. CI additions for `docs/brand.md`

- **Serif for magazine headlines:** `Georgia, Cambria, 'Times New Roman', serif`, used only in the newsletters (The Build, STEM Brief) and motion pieces, for headlines, standfirsts, pull quotes and big numbers. Body text stays in the system sans.
- **Night palette for the learners' edition:**
  - backdrop `#0A1630` to `#16305A` to `#24508A`;
  - white text;
  - gold `#F7C11A` for numbers, rules and chips, never body text on white;
  - lilac `#B9B0F2` with text `#2B2466`;
  - aqua `#74B9BD` with text `#0B2E33`.
- **Section tab:** a 14 px colour bar on the outer edge at the top of each page, in the section colour.
- **Magazine rules:** 3 px ink rule above a section, 1 px line `#E1E4E6` between stories, gold rules around pull quotes.
- **The parts masthead** as a newsletter-only logo lockup with *by Robots For All*.

## 7. Rules

- Children's privacy:
  - first names only with each parent's opt-in;
  - no photos of children; "no faces" on submitted builds;
  - nicknames as on the leaderboard.
- Learners' edition: no outside links, no sponsor, no shop, no sign-up requests.
- Only built features and published worlds are shown.
- "micro:bit" as a word; never "LEGO"; no prices; no partner names without written permission.
- Every text pair passes WCAG 2.2 AA (gold only with ink `#3B2E05`, or as numbers on the night backdrop at ≥ 20 px).
- System fonts only, Lucide icons only.
- The issue is under 1.5 MB with pictures optimised; it loads only when opened.
