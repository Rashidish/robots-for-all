# Home page redesign

> **Version:** 1.2 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (Cardboard to Innovation renders chat) · **Status:** Approved by the owner on 2026-12-19 ("This more like it. Let Claude Code make the changes")
> Mock-up: *Robots For All home page mock-up* (Design canvas, phone artboard 390 px), a claude.ai artifact. File changed: `apps/web/src/pages/index.astro` and its i18n messages (`landing_*`).

## 1. Why

The home page showed one banner and plain tiles. It didn't say what is inside the platform or who it is for, and it used one colour while the CI has several. The new page uses the CI's own colours and sells the built features.

## 2. The page, top to bottom

Phone first; on wider screens the same blocks in the reading column, tiles 3 per row.

1. **Header:** the horizontal logo without tagline (44 px high) and **Sign in** (to `/account/`, once accounts are on).
2. **Banner** (petrol 1, white dot grid): gold chip *Free to register*; H1 white 31 px *Build a robot from cardboard. Code it on your phone.*; line white 24 px *From cardboard to innovation.* (white text on petrol 1 stays ≥ 24 px).
3. **Intro** on white: *Free robotics and STEM lessons, labs and tools for learners, families, teachers and clubs across the country.* Buttons *Start learning* (primary → `/lessons/`) and *See what's inside* (secondary → `#inside`).
4. **Four points** in petrol-tint boxes, 2 per row: *Works on low-cost smartphones* · *Many lessons keep working offline* · *Built for CAPS Coding and Robotics* · *Uses very little data*. (Never "works on basic phones" or "zero-rated".)
5. **I am a…** buttons, white text and a Lucide icon: Learner `bot` petrol → `/lessons/` · Parent `house` sea glass → `/help-at-home/` · Teacher `graduation-cap` aqua sky → `/courses/` (teacher courses module) · Organiser `trophy` clubs blue → `/competitions/` (only when competitions are shown) · **Foundation** `users` in the teacher-courses deep violet → `/foundation/` (owner, 2026-12-19; only when the foundations switch is on).
6. **What's inside** (`id="inside"`): white cards 2 per row, 1 px line, 12 px radius; a 44 px icon square in a small-tag tint with the icon in its deep colour, title 16 px, one line 13 px in secondary text.

| Tile | Link | Tint | Line | Shown when |
|---|---|---|---|---|
| Lessons | `/lessons/` | petrol | From a cardboard cart to coding real robots (*…to learning AI* once AI Lab is shown) | always |
| Electronics lab | `/electronics/lab/` | clubs | Wire circuits on screen, safely | `electronics_lab` module |
| Robot worlds | `/code/` | teacher courses | Code a robot without owning one | `robot_world` switch |
| Code | `/code/` | schools | Picture blocks, blocks, then Python | always |
| Junior | `/junior/` | Junior | Grades R–2: pictures, stories and blocks | `junior` module |
| AI Lab | `/ai/` | teacher courses | Teach a computer with your own examples | `aiLabShown()` |
| Read to me | `/lessons/` | gold tint | Lessons and stories read aloud | libraries module, `read_to_me` and `voice_lessons` |
| Build with a buddy | `/code/` | petrol | Code together and take turns driving | `build_together` module |
| Families | `/help-at-home/` | schools | A Try at home activity every week | always |
| Clubs and competitions | `/competitions/` | clubs | Timers, score sheets, nicknames only | `competitionsShown()` |
| Stay safe online | `/cyber/` | petrol | Spot scams and protect your codes | libraries module (the Cyber library) |

Machines stays in the bottom menu, Badges in its Menu; About and the other languages sit at the foot of the page (*More*).

7. **From cardboard to innovation:** four steps with numbered circles: 0 Junior (Junior tint) · 1 Build (schools tint) · 2 Control (clubs tint) · 3 Integrate (petrol, white).
8. **For schools and teachers** band (aqua sky, dot grid), white button *For schools* → `/courses/`.
9. **For families and clubs** band (sea glass, dot grid), white button *For families* → `/help-at-home/`.
10. *In development · piloting in 2027.* under the About and languages links, then the site footer (unchanged; the ink footer of the mock-up is a site-wide change, queued as HP-2).
11. Bottom menu unchanged.

## 3. Rules

- Every string through i18n; system fonts; Lucide icons only; no web fonts, trackers or photos of children; no prices.
- Every text and background pair passes the contrast test (`tokens.test.ts`, WCAG 2.2 AA); touch targets ≥ 44 px.
- Dark mode: the same hues (CI §2.4); tints keep their deep colour, so they stay light squares on dark cards.
- Planned features are never shown (Learn your way, AI Lab, event tickets): each tile follows its switch.

## 4. CI change

Confirmed by the owner (2026-12-19) as CI **v1.23** (not "v1.3": the CI was already at v1.22): the small-tag tints (brand §2.3), petrol tint `#E0F0F2` and gold tint may also be used as **icon squares on home tiles and as step numbers**, always with their deep colour.

## Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-19 | Hand-off from the marketing chat; approved by the owner |
| 1.1 | 2026-12-19 | Built (Claude Code): switches per tile, the Foundation button (owner), CI v1.23, the footer left for HP-2 |
| 1.2 | 2026-12-20 | HP-2 built (Claude Code): the ink footer on every page (reverse logo, About · Privacy · languages, the other site links on a second row, *In development*, licence, copyright); the home page's own About and languages row removed. Help waits for a help page |
