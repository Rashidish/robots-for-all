# Home page redesign: hand-off for Claude Code

> **Version:** 1.1 · **Date:** 2026-12-19 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (Cardboard to Innovation renders chat); copied into the repo by the planning chat from the project doc `claude/home-page-redesign_v1.1.md`
> **Status:** the owner approved the mock-up on 2026-12-19 ("This more like it. Let Claude Code make the changes"). Queued as HOME-1 in `docs/next.md`; the owner confirmed the CI change in §4 on 2026-12-20.
> **Mock-up:** "Robots For All home page mock-up" (Design canvas, phone artboard 390 px): https://claude.ai/artifact/468xfzGgFuYAEc2wDZj5z5
> **CI:** the repo's `docs/brand.md` (v1.22) is the CI to follow; it is newer than the Project's `claude/brand-ci_v1.2.md`. Logos and icons: `brand/`.
> **File to change:** `apps/web/src/pages/index.astro` (and its i18n messages). © 2026 Rashid Ishmail.

## 1. Why

The home page shows one banner and plain tiles. It doesn't say what is inside the platform or who it is for, and it uses one colour while the CI has several. The new page uses the CI's own colours and sells the built features.

## 2. The page, top to bottom (phone first; on wider screens the same blocks in a max-width column, tiles 3–4 per row)

1. **Header:** the logo only (`RFA_logo_horizontal_color_no-tagline.svg`, 44 px high), as CI v1.12 says. Sign in stays in Menu.
2. **Banner** (petrol 1 `#2D919C`, white dot grid, 18 px radius, straight edge): gold chip *Free to register*; H1 white 31 px *Build a robot from cardboard. Code it on your phone.*; line white 24 px *From cardboard to innovation.* (white text on petrol 1 stays ≥ 24 px.)
3. **Intro on white:** *Free robotics and STEM lessons, labs and tools for learners, families, teachers and clubs across the country.* Buttons: *Start learning* (primary → /lessons/) and *See what's inside* (secondary → #inside).
4. **Four points** in grey 50 `#F6F7F8` boxes (petrol tint is retired, CI v1.5), 2 per row: *Works on low-cost smartphones* · *Many lessons keep working offline* · *Built for CAPS Coding and Robotics* · *Uses very little data*. (Don't say "works on basic phones" or "zero-rated".)
5. **I am a…** 2×2 buttons, white text, Lucide icon: Learner `bot` petrol `#087E8B` → /lessons/ · Parent `house` sea glass `#0E6F6C` → /help-at-home/ · Teacher `graduation-cap` aqua sky `#0D6477` → /courses/ · Organiser `trophy` clubs blue `#1C4C80` → /events/ (or /competitions/ when that switch is on) · fifth button, full width: Foundation `building-2` aqua sky `#0D6477` → `/for-foundations/` (FND-1, `foundation-page.md`; shown once that page exists).
6. **What's inside** (id `inside`): tiles 2 per row, white card, 1 px `#E1E4E6`, 12 px radius; a 44 px icon square in a tint with the icon in its deep colour, title 16 px, one line 13 px `#5A6368`:

| Tile | Link | Icon square | Line |
|---|---|---|---|
| Lessons | /lessons/ | `#74B9BD` / `#0B2E33` | From a cardboard cart to coding real robots |
| Electronics lab | /electronics/ (lab) | `#E6F0FB` / `#1C4C80` | Wire circuits on screen, safely |
| Robot worlds | simulator | `#EFEDFB` / `#463C8F` | Code a robot without owning one |
| Code | /code/ | `#E8F5EC` / `#1F5A33` | Picture blocks, blocks, then Python |
| Junior | /junior/ | `#FBF4DC` / `#6E5108` | Grades R–2: pictures, stories and blocks |
| Read to me | where read-aloud lives | `#FFE7A3` / `#3B2E05` | Lessons and stories read aloud |
| Build with a buddy | Build together | `#74B9BD` / `#0B2E33` | Code together and take turns driving |
| Families | /help-at-home/ | `#E8F5EC` / `#1F5A33` | A Try at home activity every week |
| Clubs and competitions | /competitions/ or /events/ | `#E6F0FB` / `#1C4C80` | Timers, score sheets, nicknames only |
| Stay safe online (icon `shield`) | /cyber/ | `#74B9BD` / `#0B2E33` | Spot scams and protect your codes |

   - **Keep today's switches:** each tile shows only when its module is on (`moduleShown`, `competitionsShown`); **Stay safe online** only once the owner releases the Cyber tab; **AI Lab** keeps `aiLabShown()`. When AI Lab is released, the Lessons line becomes *From a cardboard cart to learning AI*.
   - Machines, Badges, About and the language tiles stay reachable (Machines from Lessons and the menu; About in the footer; languages in the footer and the bottom menu).
7. **From cardboard to innovation:** four steps with numbered circles: 0 Junior (`#FBF4DC`/`#6E5108`) *Grades R–2 meet robots through pictures and stories.* · 1 Build (`#E8F5EC`/`#1F5A33`) *Cranks, gears and levers from cardboard and straws.* · 2 Control (`#E6F0FB`/`#1C4C80`) *Code a micro:bit to drive motors, lights and sensors.* · 3 Integrate (petrol, white) *Design a whole robot, like a rhino patrol rover.*
8. **For schools and teachers** band (aqua sky `#0D6477`, dot grid): *Ready-made CAPS lessons, printable sheets, assessment with SA-SAMS sheets and four free teacher courses. SACE endorsement is being applied for.* White button *For schools*.
9. **For families and clubs** band (sea glass `#0E6F6C`, dot grid): *A weekly Try at home activity, family groups and badges to share. Your child's account and certificates stay with your family.* White button *For families*.
10. **Footer** (ink `#1E2A2C`): reverse logo; About · Help · Privacy · Languages (links `#7FC9D0`); *In development · piloting in 2027. Lessons openly licensed for non-commercial use (CC BY-NC-SA 4.0).* © 2026 Rashid Ishmail.
11. **Bottom menu unchanged** (CI v1.12/v1.15: Home, Lessons, Code, Machines, Menu; the signed-in learner's own menu as today).
12. **About and the language tiles** (CI v1.11 put them under the banner) move to the footer and Menu. The owner approved this through the mock-up on 2026-12-19; record it in the CI.

## 3. Rules

- Use the CI tokens and the `Icon` component, not colours or `<svg>` written into the page: `scripts/brand-ci.test.ts` only lets those counts go down.
- Every string through i18n; system fonts; Lucide icons only; no web fonts, trackers or photos of children; no prices.
- Every text and background pair passes the existing contrast test (WCAG 2.2 AA); touch targets ≥ 44 px.
- Dark mode: same hues per CI §2.4.
- Don't show features the marketing brief marks as planned (Learn your way, AI Lab, event tickets).

## 4. CI change (confirmed by the owner, 2026-12-20)

The pastels, petrol 3 and gold tint may be used as **icon squares on home tiles and step numbers**, always with their deep text colour (`docs/brand.md` v1.23 §2.3).

## Version history

| Version | Date | Change |
|---|---|---|
| 1.1 | 2026-12-19 | Matched to the repo's CI v1.22: no petrol tint (grey 50 and petrol 3 instead), header logo only, Cyber icon `shield`, current bottom menu, About and languages move to footer and Menu, CI test rule |
| 1.0 | 2026-12-19 | First version |
