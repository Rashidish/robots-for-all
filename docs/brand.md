# Corporate identity (CI): Robots For All

> **Version:** 1.37 · **Date:** 2026-12-29 · **Owner:** Rashid Ishmail · **Status:** Approved by the owner (planning chat, 2026-12-06)
> Applies to the site, the back office, certificates, badges, sheets, slides, renders and marketing. The temporary "cardboard" palette is retired. Claude Code applies this to the product; the *Cardboard to Innovation renders* chat applies it to renders, marketing and presentations. Inspiration: the clean FNB app style (white, light greys, one strong colour, a variant per segment), **without copying FNB** (§8).

## 1. Principles

- **White and calm:** white background, light greys, one strong colour per screen in the **banner**; the rest stays quiet.
- **A variant per space:** like a bank's segment apps, each space has its own banner colour, so people always know where they are.
- **Readable on cheap phones in sunlight:** every text colour meets WCAG 2.2 AA (4.5 : 1 small text, 3 : 1 large text ≥ 24 px, or ≥ 19 px bold). Colour is never the only signal: each space also shows its name and icon.

## 2. Colours

### 2.1 Core
| Name | Hex | Use | Contrast |
|---|---|---|---|
| Page | `#FFFFFF` | Background everywhere | |
| Grey 50 | `#F6F7F8` | Section backgrounds, the bottom menu bar | |
| Line | `#E1E4E6` | Tile and card borders (1 px); **progress bar tracks** (owner, 2026-12-07) | |
| Text | `#1E2A2C` | Body text, headings on white | 14.9 : 1 on white |
| Text, secondary | `#5A6368` | Supporting text, labels; **form field edges** (they need 3 : 1, which line grey doesn't give) | 6.2 : 1 on white |
| **Petrol** | `#087E8B` | Brand colour: icons, buttons (white text), progress, selected states | white on it 4.8 : 1 |
| Petrol, deep | `#06606A` | Links and small coloured text on white | 7.3 : 1 on white |
| **Banner (petrol 1)** | `#2D919C` | Banner of the home page, public pages and the back office | white text 3.7 : 1, **large text only** |
| Petrol 2 | `#52A5AE` | Soft fills (selected tile, chart bars) with dark text | `#0B2E33` on it 5.1 : 1 |
| Petrol 3 | `#74B9BD` | Softer fills, illustrations | `#0B2E33` on it 6.5 : 1 |
| Ink on petrol | `#0B2E33` | Text on petrol 2 and 3 | |
| **Sunflower gold** | `#F7C11A` | Chips, the logo's antenna and chest, small highlights | `#3B2E05` on it 8.0 : 1 |
| Gold ink | `#3B2E05` | The only text colour on gold | |
| Gold tint | `#FFE7A3` | Light chip and badge fill | `#3B2E05` on it 11 : 1 |

**Gold is never used for text or icons on teal or white.** It is a chip or badge background with gold-ink text, or part of the logo. Never use orange anywhere.

### 2.2 Space banners
| Space | Banner | White text |
|---|---|---|
| Home page, public pages, **learner spaces** (Learn, Code, Simulate…), **back office** | Petrol 1 `#2D919C` | 3.7 : 1, large text only |
| Schools and teachers (classes, markbook, teacher courses) | Aqua sky `#0D6477` | 6.8 : 1 |
| Families and clubs | Sea glass `#0E6F6C` | 6.0 : 1 |
| `robotsforall.co.za` (commercial) | **Open**: may get its own scheme from the marketing chat | |

Mint teal is not used (owner, 2026-12-06: learners see petrol).

### 2.3 Small tags
The earlier pastels survive only as small space tags and badges, with their deep text: Schools `#E8F5EC`/`#1F5A33`, Clubs `#E6F0FB`/`#1C4C80`, Family `#FCEDE6`/`#8A3A1E`, Teacher courses `#EFEDFB`/`#463C8F`, Junior `#FBF4DC`/`#6E5108`. **On the public home page and the foundation page** (owner, 2026-12-20) these pastels, petrol 3 `#74B9BD`/`#0B2E33` and gold tint `#FFE7A3`/`#3B2E05` are also the icon squares on tiles and cards and the step numbers, always with their deep colour (`docs/design/home-page.md`, `docs/design/foundation-page.md`).

**Also as icon squares and step numbers (v1.23, owner 2026-12-19, home redesign):** these tints, **petrol tint** `#E0F0F2` (with petrol deep `#06606A`) and gold tint (with gold ink) may also fill the icon squares on home tiles and the numbered circles of steps, always with their deep colour for the icon or number, the same in dark mode. On the home page's *I am a…* buttons, clubs blue `#1C4C80` and the teacher-courses violet `#463C8F` are also used as fills with white text (8.8 : 1 and 9.1 : 1). The planning chat's hand-offs (`docs/design/home-page.md`, `docs/design/foundation-page.md`, 2026-12-20) apply the same to the foundation page's cards and steps, and also allow petrol 3 `#74B9BD` with ink on petrol `#0B2E33` there.

### 2.4 Dark mode
Kept. Page `#0F1A1C`, cards `#172427`, text `#E8F0F1`, secondary text `#B4C3C5`, lines `#2F4246`, form field edges `#8FA3A6`; banners use the same hues; links, buttons and focus `#7FC9D0` (with page-colour text on buttons). Every pair still meets AA; tests check it.

**The big screen is always dark** (big screen CI v1.1, `docs/design/big-screen-ci.md`), whatever the device's setting: page `#0F1A1C`, cards `#172427` with a `#2A3B3E` edge, text `#E8F0F1`, secondary text `#A9BABD`, light teal `#7FC9D0` accents (tokens `--color-screen-*`). Gold stays for chips and shapes; petrol, aqua sky, sea glass and clubs blue for bands.

**The landing page's hero stage is always dark** (landing redesign LP-2, owner approved the mock-up 2026-12-27, `docs/design/landing-page.md`): the header `#061A1D`, the hero and the close `#09292E` (flat: no dot grid or vignette), white text, secondary text `#BFDADC` (10.4 : 1), petrol 3 `#74B9BD` for outlines (6.9 : 1). **On the stage only, gold `#F7C11A` is a text colour** (9.2 : 1 on the hero, 10.7 : 1 on the header): the second half of the headline, the hero card's labels and *Sign in*. The *Learn your way* staircase runs `#267D90`, `#1F7586`, `#156876`, `#0D5A66`, `#084B55` with white text on every step (4.75 : 1 or more; the first step is darker than the mock-up's `#2A8296`, where white was 4.4 : 1). The badges heading's second sentence is petrol deep `#06606A`, the one petrol accent inside a heading (the hand-off's *Collect them all.*). Tokens `--color-stage-*`, `--color-on-stage-*` and `--color-stair-*`, in `styles/tokens-stage.css` (only the landing page loads them); tests check every pair.

### 2.5 Print
Certificates, sheets and cut templates print in black and white or in petrol `#087E8B` and deep tones only: pastels and petrol 1 fade on school printers. Process values (CMYK) come from the marketing chat with the logo.

### 2.6 Errors (functional)
Error messages use error red `#B3261E` (dark mode `#F2B8B5`), always with words saying what went wrong, never as decoration. It is not a brand colour: the marketing chat may replace it. Warnings use a gold-tint chip with gold-ink text. The code editor's mission strip uses gold wash `#FFF6D6` with gold-ink text (CE-3), nowhere else.

**In the product (BRAND-2 part 3b1):** pages for schools and teachers (teacher courses, the programme and tasks, Collect, moderation, the district and school statements) carry an aqua sky banner; family pages (Help at home, the weekly home page) a sea glass one. On *Your account*, each school's name sits in a small aqua sky banner, each club's and event organiser's in sea glass, and *Your children* and *Family group* in sea glass. Banners print as plain ink headings. The Electronics families keep a colour each, from the palette: brain ink on petrol, senses petrol, muscles aqua sky, nerves gold, power petrol 3.

**Page titles (2026-12-10, owner: pages without the CI):** every page's title is a banner in its space's colour (petrol 1 by default; aqua sky on teacher pages such as Junior for teachers; sea glass for families), set once in the site's base styles and the back office's, so a new page gets it without extra code. Titles already inside a banner, hidden titles and slide titles are left as they are; printed pages show the title as plain ink. On the back-office home the greeting banner takes the title's place.

**Code editor, simulator, badges and certificates (BRAND-2 part 3b2):** the editor's frame is petrol: the top bar, the Blocks/Python switch and the Download button. Other buttons are white with a petrol edge, the Junior link is a gold chip, and the workspace uses the brand greys. The coding blocks keep their MakeCode-style category colours (owner decision 2026-11-22; orange replaced in v1.7). In the robot world the robot is petrol, its trail petrol 1 and the floor white. Walls, zones, the pen line and targets picture a real arena and keep their colours, each 3 : 1 on the floor. Badges and the season badge use the palette (deep ink outlines, petrol and sea glass ribbons, gold or petrol rings); the tan of real cardboard stays only where a badge pictures cardboard. On certificates, the taking-part medal and special awards are petrol and aqua sky, and gold, silver and bronze stay as real medal colours. Printed sheets stay black and grey, apart from the Junior picture cards (v1.7). Junior's and Stories' red record button, green start card and play buttons are unchanged.

## 3. Banner

- Straight bottom edge with rounded corners (16–18 px); **never** the curved sweep of FNB's banners.
- Pattern: a faint **white dot grid** (dots 1.5 px, every 12 px, white at 15%), echoing the kit's 8 mm hole grid. No line patterns, no yellow dots.
- Text on banners: white, **24 px or larger** on petrol 1 (large text only); smaller text goes below the banner on white. On the space banners (mint, aqua, sea glass) white text may be any size.
- A banner may carry one gold chip.

## 4. Type

The phone's own system fonts for all UI (no web fonts: data and zero-rating, CLAUDE.md §2.2); Calibri or Arial in Office templates. **Poppins appears only inside the outlined logo files**, never as a font. Two weights: regular and medium. Sentence case. Headings 22/18/16 px; body 16 px; never below 12 px for learners.

**Editorial serif: newsletters and motion pieces only** (owner, 2026-12-20; widened from the STEM Brief): The Build, the STEM Brief and motion pieces may set **headlines, standfirsts, pull quotes and big numbers** in a serif already on the device: `Georgia, Cambria, "Times New Roman", "Noto Serif", "Droid Serif", serif` (no web font, no extra data; Noto Serif covers Android). Body text stays system sans. PDFs embed **Noto Serif** (SIL Open Font License) for those parts only. Nowhere else: the app's pages, lessons, certificates and sheets stay system sans.

**Night palette (The Build · for learners):** backdrop gradient `#0A1630` → `#16305A` → `#24508A`; white text (8.1 : 1 or more); gold `#F7C11A` for numbers, rules and chips (4.9 : 1 on `#24508A`, numbers at 20 px or larger), never body text on white; lilac `#B9B0F2` with text `#2B2466` (6.8 : 1); aqua `#74B9BD` with text `#0B2E33` (6.5 : 1). Only in the learners' newsletter and motion pieces.

**Magazine details (newsletters only):** a **section tab**, a 14 px colour bar on the outer edge at the top of each page in the section's colour; a 3 px ink rule above a section; a 1 px `#E1E4E6` line between stories; gold rules around pull quotes.

**The parts masthead** (`brand/newsletter/the-build-masthead.svg`): the word BUILD drawn from parts (a bolted B, a magnet U, a battery I, an L of wire and plug, a gear D), white with gold details, with *by Robots For All*: a **newsletter-only lockup** for The Build, never a replacement for the Robots For All logo.

## 5. Icons and tiles

- Outlined line icons from **Lucide** (2 px stroke, §5b), in petrol `#087E8B`, inside **rounded square tiles** (12 px radius, 1 px `#E1E4E6` border, white), label below in text colour. Four tiles per row on a 360 px phone.
- Cards: white, 1 px `#E7EAEC` border, 12 px radius, no heavy shadows.
- Bottom menu: five items (Home, Learn, Inbox, Profile, Menu); the active one in petrol.
- Buttons: primary petrol with white text; secondary white with a petrol border and petrol-deep text.

## 5b. App screens: layouts and icons (marketing chat, 2026-12-07)

The reference is `brand/layouts/RFA_app_layouts_v1.1.png` (and its HTML page): the learner home and the back-office home rebuilt in this CI, with numbered notes on what to keep and fix and a table of every icon. The owner's first mock-ups are kept for comparison in `docs/brand-refs/`; where they differ, **the reference wins**.

**Shared screen frame:** header with the **logo file** (never typed text) and search; the banner below it (straight bottom edge, rounded corners, white dot grid, white text 24 px or larger only, so small labels such as "Back office" go in the header, not the banner); content on white; the bottom menu (Home, Learn, Inbox, Profile, Menu; the active item petrol).

**Learner home, in order:** banner with the greeting and a large subtitle; a **Continue** card overlapping the banner (lesson, "Step x of y" in petrol link, a petrol progress bar on a **grey `#E1E4E6` track**); icon tiles 4 per row (Lessons, Code, Simulate, Machines, Electronics, Compete, Together, Badges); the heading **This season in ink** (headings are never petrol) with a card and a **gold-tint chip** ("New", gold ink text); the bottom menu.

**Back-office home, in order:** header with the logo and the label "Back office"; banner with the greeting; summary cards 2 per row (Waiting for review, Legal switches on, Events this month, AI spend this month; label ink 2, number ink); tiles Review, Events, Impact, Switches.

**Icons: Lucide only.** Lucide (open source, ISC licence) is the only icon set allowed; icons are served as our own SVG files in petrol (`brand/icons/`), never from a CDN. `brand/icons/icons.json` (the icon map) links each label to its Lucide name, and the code uses that map so every screen uses the same icon. The 52 icons include Machines = `bolt`, Together = `users`, Switches = `toggle-right`, Simulate = `bot` (a robot head: the closest Lucide has); the code editor's toolbar and buttons (code editor redesign CE-R1) use Back = `chevron-left`, More = `ellipsis`, Send to micro:bit = `usb`, Undo = `undo-2`, Redo = `redo-2`, Run = `play` (filled), Close = `x`, Search = `search` and Down = `chevron-down`. New icons need a new row in the map and a new version of this file. The licence is in `brand/icons/LICENSE`. In the site, `Icon.astro` draws a mapped icon inline in the current colour (petrol on tiles), and the header shows `logo-color.svg` (`logo-reverse.svg` in dark mode), copies of the no-tagline lockups; the favicon is the colour mark and the app icons are `RFA_app_icon_*` (a test keeps the copies identical).

**Fixes the reference makes to the first mock-ups:** straight banner edge (not curved); the logo file instead of typed text; no white text under 24 px on banners (subtitle enlarged, "Back office" moved to the header); progress track grey `#E1E4E6` (the pale teal is not in the palette); "This season" heading in ink, not petrol; the "New" chip in v1.1 gold, not the old pale yellow.

## 6. Logo (final, from the marketing chat, 2026-12-06)

- **Mark ("B3 Separated"):** a friendly flat robot, arms raised, breaking out of an open-topped ring (the ring is the round MDF base; its dots are the mounting holes). Robot petrol `#087E8B`; details (ring, hands, feet) deep petrol `#0D6477`; antenna ball and chest panel sunflower gold `#F7C11A`. A clear gap always separates the hands from the ring.
- **Wordmark:** "Robots For All" in Poppins Bold converted to outlines: "Robots" ink `#1E2A2C`, "For All" petrol `#087E8B`. Never retype it; use the files.
- **Tagline:** FROM CARDBOARD TO INNOVATION, Poppins Medium capitals, wide letter-spacing, ink 2 `#5A6368` (in the files).
- **Supporting line** (owner via RaF Marketing, 2026-12-25; SL-1): *Engineers start with cardboard*, under the tagline in the home page hero and at the top of `/pilot/` (i18n key `supporting_line`). Never in the logo lock-up, team jersey, compliance statements or official documents (brand name and tagline only).
- **Lockups:** horizontal (primary: mark left, wordmark and tagline right), stacked, mark alone (small spaces, avatars, favicons).
- **Versions:** colour (white or light grey backgrounds); reverse (petrol or ink backgrounds: robot white, details soft teal 2 `#74B9BD`, gold kept); one colour (ink, white or petrol).
- **App icon:** a petrol tile with the faint white 12 px dot grid and the reverse mark; corner radius 22% of the tile.
- **Clear space:** 2x on every side, x = the antenna ball's diameter. **Minimum size:** horizontal 30 mm / 120 px, stacked 20 mm / 80 px, mark 8 mm / 24 px.
- **Don't:** stretch, rotate, recolour, outline, shadow or animate it (no motion spec yet); let the hands touch the ring; put it straight on a photo (use a white or petrol panel); use orange.
- **Files** (`brand/logo/`, from the owner): `RFA_logo_horizontal_{color|reverse|mono_dark|mono_white}[_no-tagline].svg/.png`, `RFA_logo_stacked_…` (same variants), `RFA_mark_{color|reverse|mono_dark|mono_white}.svg/.png`, `RFA_app_icon_{1024|512|192|180|64|32}.png`, `RFA_brand_sheet_v1.1.pdf`. Transparent files use true cut-outs (eyes, hand gaps and holes show the background). The site serves the SVGs from our own domain.
- Branding rules from `docs/kit-design-rules.md` still apply: Robots For All and its kit name Sakha the only brands; "brick-system compatible", never "LEGO"; "micro:bit" as a word, never its logo.

**Print values (CMYK, calculated; proof on coated stock, FOGRA39):** petrol 94 9 0 45 · petrol link 94 9 0 58 · banner petrol 71 7 0 39 · deep petrol 89 16 0 53 · families teal 87 0 3 56 · soft teal 1 53 5 0 32 · soft teal 2 39 2 0 26 · soft-fill ink 78 10 0 80 · gold 0 22 89 3 · gold ink 0 22 92 77 · gold tint 0 9 36 0 · ink 32 5 0 83 · ink 2 13 5 0 59 · line grey 2 1 0 10 · light grey 1 0 0 3.

## 7. Sub-brands

- **Cardboard to Innovation** (the kit line): kraft brown accents on packaging, renders and cut sheets, with the Robots For All wordmark; the platform itself never uses kraft brown.
- **robotsforall.co.za** (commercial): open (§2.2).
- **Co-branding** (partners, sponsors, outside events like ITU): their logos sit in the event's branding pack (event builder EV-26) on white, never recoloured; our banner colour stays ours.

## 8. Look-alike rules (FNB)

The style is inspired by the FNB app; it must not look like FNB:
1. Our own teal (petrol), darker and bluer than FNB's brighter teal; never FNB's exact colour.
2. Our own dot-grid pattern, never FNB's line pattern.
3. A straight-edged banner, never FNB's curve.
4. Sunflower gold, never FNB's orange.
5. Our robot mark and wordmark on every screen.
The question goes to the lawyer (`docs/legal/lawyer-review.md` §3.1, kit designs and brand).

## 9. Who does what

- **Claude Code:** puts §2–5 into the design tokens and components (site, back office, certificates, badges, judge app, printed sheets), with a test that checks each text and background pair meets §1. Queue item BRAND-2.
- **Cardboard to Innovation renders chat:** logo files (done, v1.1), slide and document templates, renders and marketing in this CI; the motion spec for the logo (open).
- **Planning chat:** changes to this file (a new version and a history row), the queue and the lawyer pack.

## 10. Newsletters: The Build and STEM Brief (RaF Marketing, The Build hand-off v1.0 §6, 2026-12-20)

These apply **only inside the newsletters** (The Build, STEM Brief) and motion pieces; the rest of the platform keeps §2–§5.

- **Serif for magazine headlines:** `Georgia, Cambria, 'Times New Roman', serif` (system fonts, no web font), for headlines, standfirsts, pull quotes and big numbers. Body text stays in the system sans.
- **Night palette for the learners' edition:**
  | Name | Hex | Use |
  |---|---|---|
  | Night 1 | `#0A1630` | Backdrop (top), cover and back cover |
  | Night 2 | `#16305A` | Backdrop (middle) |
  | Night 3 | `#24508A` | Backdrop (bottom) |
  | White | `#FFFFFF` | Text on the night backdrop |
  | Sunflower gold | `#F7C11A` | Numbers, rules and chips; never body text on white (on gold, text is gold ink `#3B2E05`; on the night backdrop, numbers of 20 px or more) |
  | Lilac | `#B9B0F2` | Section and level chips, with text `#2B2466` |
  | Aqua (petrol 3) | `#74B9BD` | Section and level chips, with text `#0B2E33` |
- **Section tab:** a 14 px bar in the section's colour on the page's outer edge, at the top of each page.
- **Magazine rules:** a 3 px ink rule above a section, a 1 px line `#E1E4E6` between stories, gold rules around pull quotes.
- **The parts masthead** (`brand/newsletter/the-build-masthead.svg`, white with gold details): BUILD drawn from parts (a bolted B, a magnet U, a battery I, an L of wire and plug, a gear D), a newsletter-only logo lockup with *by Robots For All*; the Robots For All logo stays on the cover and back cover.
- **Pictures:** robots are the characters; people appear only as illustrations, never photos of children. The monthly cover is a studio render of one of our builds on the night backdrop.

## 11. Presentations: the PowerPoint template (RaF Marketing, owner approved 2026-12-28)

The template (`Robots For All template.potx`, 7 layouts: Cover, Section, Split, Inner Sketch, Inner, Picture, Close) and a 10-slide sample deck come from the RaF Marketing chat; the record is the project doc `claude/deck-template_v1.0.md`. Anything that makes slides (decks, the growth engine's proposals) follows it:

- **Petrol gradients** only on the cover, section and close slides: deep petrol `#0D6477` to petrol `#087E8B`, a touch of `#0A4F5E` in one corner; the older near-black version is retired. Inner slides white with grey 50 `#F6F7F8` cards and a grey 200 `#E3E7E9` hairline; titles in ink `#1E2A2C`, body `#5A6368`, small section labels in petrol.
- **Gold** `#F7C11A` (text on it `#3B2E05`) for one highlight a slide only. No orange, no curved sweeps, no hexagons.
- **The rhino** is the open-back cardboard kit rhino with the micro:bit standing in its back (3D model `rhino-floor.blend`); the realistic 2D rhino is retired. The Sakha car appears on the *Our answer* slide only.
- Laptop and phone mock-ups on one platform slide only. No stock photos, prices, partner names, surnames, invented numbers or testimonials. Calibri throughout (titles 36–50 pt, body 14–19 pt).

## 12. The app frame: all pages revamp (owner, 2026-12-29; spec `docs/specs/app-pages-revamp.md`)

**The owner's words** (approved through the mock-up, 2026-12-28 and 29): "no angles at all in the app"; small rounded corners on cards and buttons "make it more premium"; slim headers on phones; the video scrolls under the header; dividing lines on the four explainers; Organiser and Foundation cards the same as the others; animated steps, with Mpho. The aim: one shared frame and one set of parts on every page, luxury EdTech that is still light on data. Where this section and §3, §5 and §5b differ, **this section wins** in the app; print, slides and marketing keep theirs.

- **Header (APR-1):** floats over the page, which scrolls under it. Petrol glass (`--glass-header`, blur 14 px, saturate 1.4), the reverse logo (28 px), a small **gold label** naming the part of the site (12 px capitals, letter-spacing .16em) and the page's title in white (22 px; two smaller lines when long). It is the page's title banner now: the page keeps its `<h1>` for screen readers and print. 112 px tall; after 48 px of scroll 56 px, the title in the bar and the logo and label hidden; back at the top the full header returns. Reduce motion: no animation. Owner's review (2026-12-29 13:48, mock-up photos in `docs/design/apr-mockup/`): the glass is the spec's brighter deep petrol, `#0D6477` to `#0A5C6C` at 96% and 94%. Small gold text on it (the label, ticket labels) is the **light gold `#FFCF33`** (4.6 : 1 and 5.2 : 1, AA); big gold text (24 px and up) stays `#F7C11A` (4.1 : 1, AA for large text). Sign in in the header is an outlined button. Pages sit on the **light petrol-grey `#EEF4F5`** (`--color-page`) with white cards.
- **Bottom menu (APR-2):** the same items, on glass: white at 90% with the header's blur and a 1 px top line. The current item petrol with a short gold bar under it.
- **Lite mode (APR-3):** with Save-Data or a slow connection, no blur anywhere (the same colours) and posters instead of video.
- **Shapes (APR-4):** **no angles or diagonal edges anywhere in the app**, no clip-path slants (print and marketing only). Cards 16–20 px corners (`--radius-card` 16, `--radius-ticket` 18), buttons 10–14 px (`--radius-button` 12). No decorative curves, no hexagons.
- **Colour (APR-5):** petrol `#087E8B`, deep `#0D6477`, petrol 1 `#2D919C`, ink `#1E2A2C`, gold `#F7C11A` (text on gold `#3B2E05`), grey 50 `#F6F7F8`. **Gold for the one main action on a screen** (a gold button with gold-ink text) **and for small labels on petrol**, which the rule in §2.1 now allows on the header glass and the ticket. No orange.
- **Pictures (APR-6):** **gold line art as inline SVG**, not renders or photos: Mpho (the open-back rhino with the micro:bit in its back), the starter car, gears, the line follower and a nugget (`LineArt.astro`, the brand checks' one allowed picture file). Always decoration with words beside it. A picture may draw itself in on Home, a topic's hero card, Junior and empty states only; never under reduce motion or in lite mode.
- **Build ticket (APR-7):** the house card for anything you build or do (lessons, challenges, the event pass, Continue): a deep petrol block (`#0D6477` to `#0A5C6C`) with a light gold label (BUILD TICKET · BUILDER), a big light journey title (BOX → CAR), a subtitle and line art; a 2 px dashed tear line `#C9DDE0`; then the details and one gold button.
- **Type and icons (APR-8):** system fonts, Lucide through `Icon`, every string through i18n.
- **Accessibility (APR-9):** touch targets 44 px or more; WCAG 2.2 AA, the small gold labels on glass included (tests check every pair); real buttons and links.
- **Data (APR-10):** a page's first screen about 150 KB or less, 50 KB or less in lite mode, checked in CI (`scripts/first-screen.mjs`); the home video loads after the first screen, never in lite mode.
- **The code editor** keeps its full-screen tool frame (code editor redesign), with no shared header or bottom menu.

## Version history

| Version | Date | Change |
|---|---|---|
| 1.37 | 2026-12-29 | App pages revamp v1.1 (`docs/design/revamp`): the kit's tokens (`--rfa-*`) and gold line art (`art/*.svg`) as handed over; small text on petrol keeps AA with the light gold label and `#D7EEF0` for the ticket's LEVEL / TIME (Claude Code) |
| 1.36 | 2026-12-29 | One icon for Home's Who are you? (all pages revamp APR-b): Organiser = `flag`; 53 icons (Claude Code) |
| 1.35 | 2026-12-29 | §12 the app frame from the all pages revamp (APR-a, owner's words recorded): the floating petrol-glass header with gold label and title that shrinks from 112 to 56 px, the glass bottom menu with a gold bar, lite mode, no angles, corner radii, gold for the one main action and small labels on petrol, gold line art, the build ticket, the first-screen size check (Claude Code) |
| 1.34 | 2026-12-29 | Gold wash `#FFF6D6` (`--color-gold-wash`, gold-ink text) for the code editor's mission strip only (code editor redesign CE-3, CE-R2); the selected block's gold ring in the editor |
| 1.33 | 2026-12-29 | Nine Lucide icons for the code editor redesign (CE-R1): Back, More, Send to micro:bit, Undo, Redo, Run, Close, Search, Down; the editor's toolbar is petrol 2 `#0D6477` (the schools banner token) with white text and its Run gold with gold-ink text |
| 1.32 | 2026-12-28 | §11 the PowerPoint template from RaF Marketing (owner approved): petrol gradients on openings only, the open-back cardboard rhino, gold one highlight a slide, devices on one slide; the realistic 2D rhino and near-black gradient retired |
| 1.17 | 2026-12-16 | Checked in CI (CI-1a, `scripts/brand-ci.test.ts`): colours written straight into pages and components only go down (a baseline per file; pictures of real things marked "real colour"), no heading in petrol, no banner text under 24 px, every page in the shared frame. The class kit page in cards with a gold-tint warning; badge wall posters' headings in ink |
| 1.18 | 2026-12-16 | Icons checked in CI (CI-1b): no more inline `<svg>` than the baseline, no icon library; the brand gallery at `/gallery/` on the drafts preview (`npm run gallery`) |
| 1.19 | 2026-12-16 | Form controls on the palette by default (`base.css`, CI-1c1): ink text, control-grey borders, petrol ticks and radios, white selects and buttons, muted when disabled |
| 1.29 | 2026-12-21 | Restored the planning chat's own rows 1.23 to 1.25, overwritten when the combined build PR #716 was merged (their text is kept below as written; the rules are in §10 and the home and foundation sections already). Planning 1.23 (2026-12-20): Owner: the new public home page (`docs/design/home-page.md`): pastels, petrol 3 and gold tint as icon squares and step numbers there and on the foundation page; About and the language tiles move from under the banner (1.11) to the footer and Menu. Planning 1.24 (2026-12-20): Owner: editorial serif for the STEM Brief only (headlines, standfirsts, pull quotes; device fonts Georgia/Cambria/Noto Serif; Noto Serif embedded in the PDF). Planning 1.25 (2026-12-20): Owner (The Build design): serif widened to newsletters and motion pieces (Georgia, Cambria, Times New Roman); the night palette; section tabs and magazine rules; the parts masthead as a newsletter-only lockup |
| 1.31 | 2026-12-27 | The landing page's hero stage (landing redesign LP-2, LP-a): header `#061A1D`, stage `#09292E`, gold as text on the stage only, the staircase shades with a darker first step, the one petrol accent in the badges heading (§2.4) |
| 1.30 | 2026-12-26 | The supporting line *Engineers start with cardboard* on the home page hero and `/pilot/` (SL-1) |
| 1.28 | 2026-12-20 | Two icons for the Junior picture guides (guides GD-6, GD-c5): Point = `pointer` (the pointing finger) and Next = `arrow-big-right` (Claude Code) |
| 1.27 | 2026-12-20 | §10 Newsletters (RaF Marketing's The Build hand-off v1.0 §6, owner's request): serif headlines, the night palette, section tab, magazine rules and the parts masthead, only inside the newsletters (Claude Code) |
| 1.26 | 2026-12-20 | Logged from the planning chat (#699, its v1.23): the home and foundation page hand-offs in `docs/design/`; the icon-square tints also on the foundation page, with petrol 3 and ink on petrol allowed there (§2.3). About and the languages already moved to the footer with HP-2 |
| 1.25 | 2026-12-20 | Big screen (big screen CI v1.1, `docs/design/big-screen-ci.md`): always dark, with its own tokens `--color-screen-*` (page `#0F1A1C`, card `#172427`, edge `#2A3B3E`, text `#E8F0F1`, muted `#A9BABD`, accent `#7FC9D0`), §2.4 |
| 1.24 | 2026-12-20 | Foundation page (owner, 2026-12-20): Foundation = `handshake`, Live class = `video`; aqua sky as the home page's Foundation button; 37 icons |
| 1.23 | 2026-12-19 | Home redesign (owner, 2026-12-19): small-tag tints, petrol tint `#E0F0F2` and gold tint also as icon squares on home tiles and step numbers, with their deep colour; clubs blue and teacher-courses violet as button fills with white text; Teacher = `graduation-cap`; 35 icons |
| 1.22 | 2026-12-18 | Two icons for the home tiles (AI Lab AI-1, AI-2): Cyber = `shield`, AI Lab = `brain`; 34 icons |
| 1.21 | 2026-12-17 | Two icons for the Junior screens' frame (junior-tab JT-5, JT-6): Say it again = `volume-2`, For grown-ups = `lock`; 32 icons |
| 1.20 | 2026-12-17 | Five icons for the Junior tab (junior-tab JT-1, JT-4): Junior = `smile`, Stories = `book-open`, Build = `scissors`, Parts = `puzzle`, Stay safe = `shield-check` (Code and Badges keep theirs); 30 icons |
| 1.16 | 2026-12-10 | Every page title is a banner in its space colour (site and back office), after the owner found pages without the CI |
| 1.15 | 2026-12-08 | Owner: the learner's fifth bottom-menu item reads **Inbox** (not News), as in §5b; it still opens the newsletter's child edition |
| 1.14 | 2026-12-08 | The learner's bottom menu gets its fifth item: News (the newsletter's child edition) with the Inbox icon, between Learn and Profile; elsewhere News is in Menu for people signed in. A petrol dot marks a new issue (newsletter NL-a1) |
| 1.13 | 2026-12-08 | Six icons for Build together's picture messages (BT-A2): Thumbs up = `thumbs-up`, Your turn = `repeat-2`, Look here = `eye`, Help = `hand`, Try it = `play`, Well done = `star`; 25 icons |
| 1.12 | 2026-12-08 | Owner: the bottom menu on every page (Home, Lessons, Code, Machines, Menu; Menu holds Electronics, Badges, Compete, About, Privacy and the languages); the header is the logo only. A signed-in learner's own page keeps its bottom menu (Home, Learn, Profile, Menu) |
| 1.11 | 2026-12-08 | Owner: the public home page has no text menu; About (`info`) and each other language (`languages`, named in itself) are tiles under the banner with the rest. Other pages keep the text menu |
| 1.10 | 2026-12-07 | Applied to the code editor, simulator, robot world, badges, season badge and certificates (BRAND-2 part 3b2); BRAND-2 done |
| 1.9 | 2026-12-07 | Applied to the remaining screens (BRAND-2 part 3b1): space banners on school and family pages and account sections, error red as a functional colour (§2.6, for the marketing chat to confirm), gold-tint warnings, Electronics family colours from the palette |
| 1.8 | 2026-12-07 | Learner home built (BRAND-2 part 2b1): seven tiles until Together has a page; the bottom menu has Home, Learn, Profile and Menu, with Inbox added once learners have an inbox (the newsletter's child edition) |
| 1.7 | 2026-12-07 | Owner (choice B): no orange anywhere. Coding blocks Motors petrol 2 `#0D6477`, Motor driver deep ink `#0B2E33`, Lists ink 2 `#5A6368`; Junior Repeat cards gold with gold-ink pictures, When tapped cards gold ink, the Junior board grey with gold-tint current mission and gold stars. Pictures of real things keep their own colours |
| 1.6 | 2026-12-07 | The brand files in the repo: icon map is `brand/icons/icons.json`, Lucide licence, how the site uses the logo and icons (BRAND-2 part 2a) |
| 1.5 | 2026-12-07 | Applied in the product: progress tracks in line grey `#E1E4E6` (petrol tint retired), headings such as *This season* in ink; form field edges in ink 2 and the dark-mode greys, chosen by Claude Code for contrast (BRAND-2 part 1) |
| 1.4 | 2026-12-07 | From the marketing chat: §5b App screens (shared frame, home and back-office order, Lucide the only icon set with an icon map, the six fixes to the first mock-ups); layout reference in `brand/layouts/`, icons in `brand/icons/` |
| 1.3 | 2026-12-07 | Owner: reference layouts for the home page and back office home with icon tiles (§5b, pictures in `docs/brand-refs/`) |
| 1.2 | 2026-12-06 | From the marketing chat's CI v1.1: sunflower gold `#F7C11A` replaces sun yellow, gold tint, final logo (B3 Separated) with lockups, versions, sizes and files, print values, Poppins only in logo files, no orange |
| 1.1 | 2026-12-06 | Owner: learner spaces use the petrol 1 banner; mint teal dropped |
| 1.0 | 2026-12-06 | First CI, chosen by the owner: white background, petrol 1 banner for home, public and back office, space banners (mint, aqua sky, sea glass), white dot grid, sun-yellow chips, contrast rules, look-alike rules |
