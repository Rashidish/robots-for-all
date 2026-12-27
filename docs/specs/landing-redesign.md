# Spec: Landing page redesign and the "One robot, start to finish" hero card

> **Version:** 0.1 · **Date:** 2026-12-27 · **Owner:** Rashid Ishmail · **Status:** Approved by the owner (2026-12-27, mock-up "I'm happy"); reviewed and queued by the planning chat
> Hand-off: `docs/design/landing-page.md` (RaF Marketing, v1.0, copied from the project doc `claude/landing-redesign-and-hero-card_v1.0.md`). Mock-up: *Home hero try-it mockup* (Design canvas, artboards Step 1–7, phone 390 px, desktop 1280 px), a claude.ai artifact.
> Replaces the home page layout of `docs/specs/home-redesign.md` (HOME-1, HP-1, HP-2); the footer (HP-2) stays. File: `apps/web/src/pages/index.astro` and its i18n messages.
> **Built:** LP-d (2026-12-27): the starter car base lesson `p1-car-01` (Phase 1, Grades 4–5, draft, AI-drafted) with two true-scale A4 sheets, `car-base` (150 × 130 mm base, two 12 × 66 mm wheel slots, two 23 × 23 mm servo cutouts, skid and cable-tie holes) and `car-wheels` (four 60 mm discs); the lesson builds a rolling base with a skewer axle in straw bushings and a bottle-lid skid, ready for two micro servos in Phase 2. Review and build test (servo fit included) are in `docs/test-plan.md`.
> **Built:** LP-a (2026-12-27): the new page on the drafts preview (`components/HomeLanding.astro`; today's page stays live as `HomeToday.astro` until LP-g), every block of the hand-off §3 at 360 px and 1280 px in i18n, the header's stage look and wide-screen places menu, the hero stage tokens and stair shades with their AA pairs (`docs/brand.md` 1.31), the seven sample badges from `landing-badges.ts`, step 1's poster and the badge pictures precached (loops never), the four petrol band icons from lucide (ISC).
> **Built:** LP-b (2026-12-27): the hero card player (`components/HeroCard.astro`, only on the landing page): seven steps with tabs, back and next and the badge row lit up to the step; autoplay that stops on any touch, with Pause and Play always shown (WCAG 2.2.2); posters only with reduced motion, Save-Data or a slow connection until a step is chosen; loops loaded one at a time once the card is on screen, never cached; posters cached for offline. It plays LP-c's files (`public/video/home/<n>-<key>.jpg` and `.mp4`) and shows the bottom 376 px of each 440 px frame, so the gold label filmed into the top left is never shown twice (owner decision in the files' README).
> **Built:** LP-e (2026-12-27): the featured makers strip on the home page, built only while the site switch `home_featured_makers` is on. The switch starts off and waits for the lawyer (lawyer review §3.22). It is a sub-switch of the community projects module (migration 0525). The monthly featured shelf and the Featured Maker badge (PL-c4) don't depend on it.

## 1. Purpose

Show the platform instead of describing it: one real robot's journey (Cut → Build → Wire → Code → Test → Teach → Compete) in the hero, badges as the reason to keep going, and a clear door for each visitor. The page, blocks and words are as in the hand-off (§2 and §3 there); this spec adds the planning chat's review (§2) and the rules Claude Code builds to (§3).

## 2. Review against the platform (planning chat, 2026-12-27)

| Checked | Finding | Decision |
|---|---|---|
| Every screen in the card is built | Templates, Machines (`gear-train`), electronics lab views, Python/blocks/Junior editor, simulator (`twisty-line` world), AI Lab line tuner (`LineTuner.svelte`), event big screen: all built | Keep |
| The 7 badges named | All exist in `content/badges` (cardboard-builder, machine-explorer, i-can, python-reader, robot-coder, ai-trainer, builder-level) and Featured Maker (project library PL-c4b), but **all are drafts** | Page may show them; go-live waits for their review (LP-g) |
| Gear train topic (step 2) | `content/machines/gear-train` is a draft | Review before go-live (LP-g) |
| Starter car base template (step 1) | **Not in the repo** | New lesson and template (LP-d) before go-live |
| Colours `#061a1d` (header) and `#09292e` (hero stage) | Not in `docs/brand.md` | Owner approved the mock-up: add both to brand.md as *hero stage* tokens with their contrast pairs (LP-a) |
| Allowances (2026-12-26) | *Free to register*, *Start free* and *Free lessons, labs and tools* are true; the schools block says no "free" | Keep; no "everything free for schools" anywhere |
| Featured makers strip | The badge and monthly shelf exist; *appear in our monthly newsletter, shown by school and team* is a new public claim and newsletter use | Behind a site switch, off until the owner and the lawyer confirm (lawyer review §3.22); never a ranking; no child's name |
| Accessibility | An auto-advancing player needs a visible pause (WCAG 2.2.2) and must respect reduced motion | Added (LP-5, LP-6) |
| Data | Seven video loops (about 65 s) on the home page | Budgets and save-data rules added (LP-7, LP-8) |
| Supporting line | SL-1 is built (#875); the hero uses `supporting_line` | Reuse the key |

## 3. Requirements

| ID | Requirement |
|---|---|
| LP-1 | **Page blocks and words** exactly as the hand-off §3 (header, hero, petrol band, *Inside the platform*, badges, *Who are you?*, schools and families, *Learn your way* staircase, close, footer), phone first; desktop 1280 shows the same blocks wider with the hero split 50/50. Every string through i18n (`landing_*`); the existing module and switch rules for what is shown still apply (a door or card for a switched-off feature is hidden). |
| LP-2 | **CI:** `docs/brand.md` gains the hero stage tokens (`#061a1d` header, `#09292e` stage) with every text and background pair checked at WCAG 2.2 AA; system fonts, Lucide icons through `Icon`, touch targets ≥ 44 px. The staircase "1" fix from the hand-off §4 (white, or a darker first step) is applied. |
| LP-3 | **Hero card:** 7 steps as the hand-off §2 table (title, line, gold label, loop, badge row lit up to the current step); tabs 1–7, back and next; the active tab outlined in gold. |
| LP-4 | **Autoplay:** advances after each loop; any tap, key or focus on the card stops it; a visible **Pause/Play** control at all times (WCAG 2.2.2). |
| LP-5 | **Reduced motion:** with `prefers-reduced-motion`, no autoplay and posters only until a step is tapped. |
| LP-6 | **Video:** H.264 MP4, muted, `playsinline`, no sound track, each with a poster and a short text alternative (`aria-label` from i18n); served from our own domain (`apps/web/public/video/home/`); the meaning is always in the title and line, never only in the video. |
| LP-7 | **Low data:** the page's first load adds only the step 1 poster (≤ 40 KB) to today's budget; loops load when the card is on screen, one at a time, each ≤ 400 KB; with *Save-Data* or a slow connection, posters only until tapped. The CI size check covers the page. |
| LP-8 | **Offline:** posters are cached by the service worker; loops are not precached. Offline, the card shows posters and words. |
| LP-9 | **Badges block:** sample states (Earned, Next, Coming up) are illustrations, not the visitor's own; the 7 badges in the hand-off order; no ranking of learners anywhere. |
| LP-10 | **Featured makers strip** behind the site switch `home_featured_makers`, **off**; on only after the owner records the lawyer's answer on §3.22. Wording as the hand-off; makers by school and team only. |
| LP-11 | **Starter car base:** a Phase 1 lesson with its printable A4 template (base outline, wheel slots, servo cutouts, holes; true scale, cut and fold lines), reviewed and build-tested before the page goes live. |
| LP-12 | **Rules from the hand-off §4** apply in full (brick-system compatible, *micro:bit* as a word, no orange, prices, partner names, surnames, invented numbers or testimonials). The kit name *Sakha* may show: it is part of Robots For All (owner, 2026-12-27). |
| LP-13 | **Go-live:** the new page replaces today's on the drafts preview first; it goes to the live site only when LP-g is done (badges, gear train and starter car reviewed, owner's look on the drafts preview). |

## 4. Acceptance criteria

1. At 360 px and 1280 px the page matches the mock-up's blocks and order; axe passes; Lighthouse mobile 90+ for performance and accessibility.
2. The card's pause control stops autoplay; reduced motion and Save-Data show posters only (tests).
3. First load stays within budget with the step 1 poster; no loop loads before the card is on screen (test).
4. With `home_featured_makers` off, the strip is not rendered (test).
5. Every string has an i18n key; every text pair passes AA (test).

## 5. Threat notes

No accounts, uploads or messages on the page. The featured strip names schools only, behind a legal switch. Videos come from our own domain; no third-party player.

## 6. Work plan

LP-a page and CI tokens · LP-b hero card player · LP-c loops and posters into the repo · LP-d starter car lesson and template · LP-e featured strip switch · ⏸ LP-g go-live after the people checks.
