# Spec: All pages revamp (APR)

> **Version:** 1.1 · **Date:** 2026-12-29 · **Owner:** Rashid Ishmail · **Status:** Approved by the owner (2026-12-29 10:19: "High priority, finish today")
> Written by the RaF Marketing chat; queued by the planning chat (project doc `claude/app-pages-revamp_v1.0.md`). Mock-up (design canvas, private to the owner): https://claude.ai/artifact/EWQcsuCUtunAFkQB6Zhg3g (boards: Home visitor and signed in; Main (Lessons), Ticket, TicketScrolled; Machines and "Detail: a Machines topic"; Compete and Menu; Junior home, My page, the teacher console, the event pass, the picture PIN sign-in). The code editor is `docs/specs/code-editor-redesign.md`.
> **Owner instructions (2026-12-29):** Slices A to C on the drafts site **by this evening** (the main platform film may be re-shot tonight for a Wednesday meeting); then D and E. Post the preview link after each slice. **Keep only built features.** Report each page's first-screen data size before and after.
> Works with the landing page redesign (`docs/specs/landing-redesign.md`, built on drafts, waiting on reviews): see §4. The CI is `docs/brand.md`, with the changes in §2, recorded there in Slice A.

## 1. Why

The product is strong, but the pages don't feel premium or easy on a phone: banners take a third of the screen; styles differ from page to page; lessons read as lists rather than things to build.

The owner approved this direction through the mock-up on 2026-12-28 and 29. The owner's own words, to be recorded in `docs/brand.md`: "no angles at all in the app"; small rounded corners on cards and buttons "make it more premium"; slim headers on phones; the video scrolls under the header; dividing lines on the four explainers; Organiser and Foundation cards the same as the others; animated steps, with Mpho.

The goal is one shared frame and one set of parts, applied to every page: luxury EdTech that is still light on data.

## 2. The shared frame (APR-1 to APR-9; every page gets it)

| Part | Rule |
|---|---|
| **Header (APR-1)** | Floats over the content, which scrolls underneath. Petrol glass: `linear-gradient(135deg, rgba(13,100,119,.96), rgba(10,92,108,.94))` with `backdrop-filter: blur(14px) saturate(1.4)`. **Full state, 112 px:** logo (28 px), search (44 px button), a small gold label (10 px, letter-spacing .16em, `#F7C11A`) and a 22 px white title. **After 48 px of scroll, 56 px:** the title moves into the bar and the logo and label hide; only the title and search remain. Back at the top, the full state returns. Reduce motion: not animated. Content starts 16 px below the full header. |
| **Bottom menu (APR-2)** | Same items (Home, Lessons, Code, Machines, Menu), now glass: white at 90% with the same blur and a 1 px top border, so the page scrolls under it. The active item is petrol with a short gold bar underneath. |
| **Lite mode (APR-3)** | No blur anywhere: the same colours at the same opacity. |
| **Shapes (APR-4)** | **No angles or diagonal edges anywhere in the app,** no clip-path slants (print and marketing only). Cards 16–20 px corners, buttons 10–14 px. No decorative curves, no hexagons. |
| **Colour (APR-5)** | Petrol `#087E8B`, deep `#0D6477`, petrol 1 `#2D919C`, ink `#1E2A2C`, gold `#F7C11A` (text on gold `#3B2E05`), grey 50 `#F6F7F8`. Gold for the **one main action** on a screen and for labels on petrol. No orange. |
| **Pictures (APR-6)** | **Gold line art as inline SVG,** not renders or photos: Mpho (the open-back rhino), the starter car, gears, the line follower and a nugget. A path may **draw itself in** (`pathLength="1"`, stroke-dashoffset) on Home, a topic's hero card, Junior, empty states and **the build tickets** (owner review 2, 2026-12-29: drawn in, then settling, as each ticket scrolls into view, once per session; finished under reduce motion, in lite mode and without JavaScript); never under reduce motion. Mpho is drawn whole as the open-back kit rhino (shapes from `docs/design/junior-door-art.md` §3); the car is the starter car base (flat oval base on wheels, the micro:bit on a tower). (The brand check against inline `<svg>` gets an allow-list for this set.) |
| **Build ticket (APR-7)** | The house card for anything you build or do: a compact petrol header block (owner review 2: about half the first height) with a small gold label (`BUILD TICKET · BUILDER`), a light-weight journey title of about 24 px (`BOX → CAR`), a subtitle and line art; a **dashed tear line** (2 px `#C9DDE0`); then details and a gold button. Used for lessons, challenges, the event pass and "Continue". |
| **Type and icons (APR-8)** | System fonts, Lucide icons, the `Icon` component; every string through i18n. |
| **Accessibility (APR-9)** | Touch targets ≥ 44 px; WCAG 2.2 AA, including the small gold labels on glass; real buttons and links; labels on icon buttons. |

**Data limits (APR-10; CI size check):** pages' first screen under about 150 KB, or under 50 KB in lite mode; tools about 300 KB on first open, then nothing from the offline cache; the home video loads after the first screen, and not at all in lite mode (poster instead).

## 3. Pages

### 3.1 Home, visitor `/` (APR-11)
1. **Video hero, 238 px, full width.** The seven "One robot" loops play one after another, muted, looping, no controls. A gold caption chip names the step ("1 · Cut it from cardboard" … "7 · Take it to an event"). A small pause/play button in a corner. Reduce motion and lite mode: the poster, no autoplay. The header floats over the video: slim 56 px glass with the logo and **Sign in**.
2. **Flat petrol hero block:** *Build a robot from cardboard. Code it on your phone.*, then **Start free** (gold) and **See the lessons**.
3. **Four explainers on deep petrol, 2×2, divided by hairlines** (white at 18%, a cross, not boxes): Low-cost phones · Works offline · Very little data · Built for CAPS. No text cut off.
4. **The tools and badges sections,** as in the landing spec; the four tool cards **two across on a phone** (icon, title, one short line), with the **Junior picture door right under them** (owner, 2026-12-29).
5. **"Who are you?"** Five cards, same style (icon circle, label, title, link; **two across on a phone**, icon above the words, the whole card a tap target, the odd fifth card the full width, no longer sentence; owner, 2026-12-29): Learner, Parent, Teacher, **Organiser** ("Run an event or club", flag icon, /events/ or the events page that exists), **Foundation** ("Fund learners and see the impact", the I am a foundation page).
6. **"Learn your way" staircase, animated once on scroll into view:** the five level bars rise one after another (Explorer → Entrepreneur); names fade in; a gold line draws along the tops; **gold line-art Mpho hops up the steps**; a gold star pops at Entrepreneur. About 6 s, plays once, pure CSS. Reduce motion: the finished staircase with Mpho at the top.
7. **The dark close and footer,** as today.

### 3.2 Home, signed in (APR-12)
Header label `WELCOME BACK`, title "Hi, {nickname}" (nickname only). **Continue where you left off:** a build ticket for the last lesson (Step N of M, gold progress bar, **Continue**). **Today's Nugget card:** deep petrol, Mpho line art, gold play button. **Your badges strip:** earned badges in gold rings, the next dashed, **See all**. **Your tools:** four tiles (Code editor, Simulator, Electronics, AI Lab), each following its module switch.

### 3.3 Lessons `/lessons/` (APR-13)
Header label `LESSONS`, title "Build it. Code it. Test it."; level chips scrolling sideways; a "Not sure where to begin? Start here →" strip (`#FFF6D6`) to the start quiz; **every lesson as a build ticket** (level, journey title, line art; time and grades from lesson data; PRIMM steps as small chips). For School and For You stay.

### 3.4 Lesson page (APR-14)
A compact ticket header (about 150 px) **collapses to a slim bar on scroll**, keeping the title, step and gold **Next**. The lesson content follows unchanged.

### 3.5 Machines and Electronics (APR-15)
List: a two-column grid of topic tiles with gold line art. Topic page: hero card with draw-in line art; the **Read to me** bar with its "voice made with AI" label; How it works; Cheap stand-in beside Real part; a **Try it** ticket (**PREDICT → SPIN** with the predict question); Challenges with stars; save for offline in the header.

### 3.6 Compete and Menu (APR-16)
Compete: a season ticket on top, then the challenges; leaderboards stay off unless the organiser switches them on; no ranking of learners. Menu: a bottom sheet with **Junior (Grades R–2)** first as the gold chip (JR-DOOR), then the sections.

### 3.7 Junior (APR-17)
Same colours, bigger corners (24–26 px); the guide line-art character draws itself in with a speech bubble and speaker button (Mpho until the owner chooses the guide); six picture tiles about 158 px; a big round gold Home button; Grown-ups behind the existing gate; no reading needed.

### 3.8 My page `/me/` (APR-18)
Badge wall (earned in gold rings, next dashed, later grey, **Print poster**); "What I did lately" timeline with dates from data; My certificates ("Ask a grown-up to download them").
Built (APR-d2, planning chat's answers to #995): Print poster on the learner's own wall with the nickname only (the certificate-name poster stays in the parent's view); "What I did lately" is the last 10 of badges earned, lessons finished with a recording sheet saved, Nuggets got working and school tasks handed in, from what the phone already keeps; My certificates lists one certificate per badge earned, with no download for the child; later badges in grey with how to earn them, the first 12 and the rest behind *See all*.

### 3.9 Teacher console (APR-19)
**Show on projector** (gold) and **Collect work**; this week's lesson as a ticket with class progress ("[n] of [n] handed in"); where the class is stuck (step chips with counts); learners A to Z, **never ranked**, with status chips; on a laptop a side menu and tables in the same cards.

### 3.10 My event pass (APR-20)
Boarding-pass style: header "PIT → TRACK"; team, category, slot, table and hall, teams before you, role today; a torn edge; the QR with "Works without signal"; a **You're next** chip; **Whole programme** with your slot pinned.

### 3.11 Sign-in, picture PIN (APR-21)
"Hi, {nickname}", four dots, a 3×3 picture grid, **Start again**, **Not you?** Existing limits stay (5 tries, a 5-minute lock, the teacher is told).

### 3.12 Code editor
`docs/specs/code-editor-redesign.md`: the editor keeps its full-screen tool frame, with no shared header and no bottom menu.

## 4. With the landing page on drafts (LP)

The visitor Home in §3.1 **replaces the landing page's layout but keeps its content and assets**: the same seven loops and posters as the video hero in place of the tabbed hero card; the same tools and badges sections, doors (now five) and footer. The hero card is not kept as a separate section (planning chat). LP's open reviews still apply before anything goes live (the seven badges, the gear train topic, the starter car lesson); LP-g stays paused.

## 5. Order of work (all today)

1. **Slice A (APR-a):** the shared frame: header (scroll-under, shrink, lite mode), the glass bottom menu, shape and colour tokens with no angles, the build ticket component, the line-art SVG set and its draw-in utility; `docs/brand.md` updated with the owner's words.
2. **Slice B (APR-b):** Home visitor (video hero, explainers' cross lines, five doors, animated staircase with Mpho) and Home signed in.
3. **Slice C (APR-c):** Lessons as tickets and the lesson ticket that collapses.
4. **Slice D (APR-d):** Machines and topic pages, Compete, Menu, My page.
5. **Slice E (APR-e):** teacher console, event pass, sign-in, Junior polish.

After each slice: on the drafts site, with the preview link posted. A to C by this evening.

## 6. Checks

- 360 px Android phone, light mode, TalkBack: headers shrink with nothing hidden behind them; no text cut off; no angled edges.
- Reduce motion: no video autoplay, no draw-ins, the finished staircase.
- Lite mode: no blur, the poster, the first screen under 50 KB.
- Data: each page's first screen measured before and after, both reported in the PR.
- Content: only built features; no prices, invented numbers, testimonials or surnames; nicknames only; counts from data or [n].
- Lighthouse 90+ stays green. People checks in `docs/test-plan.md`.

## 7. Threat notes

No new data, accounts, uploads or messaging. Signed-in Home shows only the learner's own nickname, progress and badges, as today.

## 8. Open for the owner

The Junior guide character (Mpho for now); new block colours for the editor (CE-R4), editor only.

## Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-29 | From RaF Marketing's spec: shared frame, twelve page families, the relationship to LP, order of work for today |
| 1.1 | 2026-12-29 | Owner: on the visitor Home the tool cards and the Who are you? cards sit two across on a phone, and the Junior door moves under the tools (§3.1) |
