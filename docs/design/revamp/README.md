# App pages revamp: reference kit (v1.1)

> **Version:** 1.1 · **Date:** 2026-12-29 · **Owner:** Rashid Ishmail · **From:** RaF Marketing, through the planning chat
> **Replaces the design parts of** `docs/specs/app-pages-revamp.md` v1.0. The page list, order of work, data limits and checks in v1.0 still apply. Owner instruction (2026-12-29 15:53): **copy the code exactly, and redo Slices B and C to match the screenshots before posting preview links.**
> © 2026 Rashid Ishmail. All rights reserved.

## What is here

| Path | What it is |
|---|---|
| `reference.html` | The approved mock-up as one page (open it at 390 px). Sections A1 header and menu, A2 line art, A3 build ticket, B1 Home top, B2 staircase, C1 Lessons. Its markup is the markup to copy. |
| `code/rfa-revamp.css` | The CSS for Slices A–C, copied from the mock-up: tokens and components. `code/reference-page-only.css` is for the reference page only; don't ship it. |
| `code/rfa-revamp.js` | Header shrink and the staircase trigger (no libraries). |
| `art/mpho.svg`, `car.svg`, `follower.svg`, `nugget.svg`, `gears.svg` | The gold line art. Use as they are. |
| `shots/*.png` | The reference at 390 px, rendered from `reference.html`: `header`, `line-art`, `ticket`, `home`, `lessons`, `staircase-1/2/3` (frames at about 1.3 s, 3.5 s, 6.7 s), `staircase-final`, `reference-full`. |
| `rhino-handover/` | RaF Marketing's 3D open-back rhino kit (renders, Blender models, reference photos, `HANDOVER.md`). For marketing pictures, not for the app pages. |

## 0. Rules for this build

1. **Copy, don't redraw.** Use the SVGs in `art/` exactly. Don't make new rhino, car or machine drawings.
2. **Use the colours in `code/rfa-revamp.css`.** Every colour is a token; don't add new ones. Put the tokens in the existing token file if there is one; the values must match.
3. **Animations are part of the slice.** Slice A isn't done without the draw-in utility (`.rfa-draw`, `pathLength="1"` and staggered delays), and Slice B isn't done without the staircase.
4. **Before you post a preview link, check it against `shots/` at 390 px**: header, ticket, home, staircase (three frames) and lessons. Put your screenshot and the reference side by side in the PR.
5. **Class names can change to fit the codebase** (Astro components, scoped styles). Sizes, colours, weights, spacing, timings and SVG paths can't. The CSP allows no `style` attributes: move the reference's inline `style` (bar `--i`, `left`, `height`, background; the star's position) into classes or data attributes with the same values.

## 1. What the first Slice B and C build got wrong

| Part | Built | Mock-up (do this) |
|---|---|---|
| Ticket header text | The lesson title, big, thin, underlined, then "Phase 1" | A **journey** in 26 px weight 300, no underline (`BOX → CAR`); then a LEVEL / TIME row with labels in `#9CC7CC` |
| Ticket body | Time, grades and PRIMM chips, then a full-width Start building button | Lesson title 16 px weight 800, the "what you need" line, small PRIMM chips, the draft note, and a **44 px gold arrow tile** on the right |
| Ticket art | A new rhino and car drawn by Claude Code | `art/*.svg` |
| Hero caption chip | Solid gold | Dark `rgba(9,41,46,.85)`, 1.5 px gold border, white text, gold number |
| Hero pause | A grey "Play" text button | A 44 px dark tile `rgba(9,41,46,.7)` with a white pause or play icon and an aria-label |
| Top of Home | A full petrol header above the video | A slim 56 px bar `rgba(10,79,94,.92)` **floating over the video**, Sign in as an outlined button |
| Animation | None | The draw-in on the selected pages, and the staircase |

**Journey and art need data.** Add optional `journey` (for example `BOX → CAR`) and `art` (`car`, `mpho`, `follower`, `nugget`, `gears`) fields to lesson front matter (update CLAUDE.md §6 and the schema). The planning chat writes the wording. Until a lesson has a journey, show its **level name in capitals** (for example `BUILDER`), never the lesson title. The "what you need" line comes from the lesson's parts; time comes from lesson data.

## 2. Notes on the colours

Petrol `#087E8B` for links, kickers and door labels; deep petrol `#0D6477` for ticket heads, the Home hero block, the active level chip, the active menu item and door CTA; gold `#F7C11A` for the one main action, labels on petrol and line art, with `#3B2E05` on gold; page `#EEF5F6`; muted `#5A6368`; tear line `#C9DDE0`; video stage `#09292e`; explainers `#0A5866`; icon circles and PRIMM chips `#E6F1F2`; start strip `#FFF6D6`. Staircase bars `#2a8296`, `#1d7887`, `#13697a`, `#0d5b6b`, `#084b55`. Cards 16 px corners with shadow `0 10px 24px rgba(13,100,119,.14)`; buttons 12 px corners, 48 px high (icon tiles 44 px). Type system-ui; titles 800, the ticket journey 300.

**Two Mphos:** the gold line Mpho (`art/mpho.svg`) is for tickets and the staircase. The Junior door keeps the coloured Mpho from `docs/design/junior-door-art.md`. Don't mix them up.

## 3. Done means

- Each slice's preview matches its screenshot at 390 px (colours checked with a colour picker).
- The staircase plays once when 40% in view; the three frames match `staircase-1/2/3`.
- Reduce motion shows the finished pictures; lite mode removes the blur.
- The v1.0 checks still apply (360 px, TalkBack, data size, Lighthouse 90+).
