# Landing page redesign and "One robot, start to finish" hero card: hand-off

> **Version:** 1.0 · **Date:** 2026-12-27 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (Cardboard to Innovation renders chat)
> **Status:** the owner approved the mock-up on 2026-12-27 ("I'm happy"). Reviewed and queued by the planning chat: spec `docs/specs/landing-redesign.md` (its §2 review and §3 requirements apply on top of this hand-off).
> **Mock-up:** "Home hero try-it mockup" (Design canvas: hero card artboards Step 1–7, plus *Landing redesign: phone* 390 px and *Landing redesign: desktop* 1280 px): https://claude.ai/artifact/9pkc4Z1rUYgJgGG6aPWfnt
> **Replaces:** the home page layout in `docs/design/home-page.md` (HOME-1, built). The CI to follow is still `docs/brand.md`.
> **File to change:** `apps/web/src/pages/index.astro` (and its i18n messages). © 2026 Rashid Ishmail.

## 1. Why

The current home page says what the platform is but doesn't show it. The new page puts one real robot's journey in the hero, Cut → Build → Wire → Code → Test → Teach → Compete, filmed from our own tools. It turns badges into the reason to keep going and gives each visitor a clear door. Every screen in it comes from a built feature (platform map v1.21).

## 2. The hero card: "One robot, start to finish"

A dark stage (`#09292e`, flat, no dots or vignette) with seven steps. Each step has a short looping video from the real platform, a title, one line, a gold label naming the tool, and a badge row that fills up as you go.

| # | Tab | Title | Line | Gold label | Loop shows (real data) |
|---|---|---|---|---|---|
| 1 | Cut | Cut it from cardboard | Print the template and cut the base from a box: outline, wheel slots, servo cutouts and holes. | Printable templates | The starter car base outline traced in gold, holes punched; the deck lifts off and is sprayed petrol |
| 2 | Build | Put it together | Wheels, motors and a micro:bit on the base. The Machine library shows how each part works. | Starter kit · Machine library | Turntable of the kit, then Machines · Gear train (predict *Opposite way*; teeth 12 → 10 → 8; turns and force change) |
| 3 | Wire | Wire it safely on screen | One circuit: build it on the breakout or breadboard, check it as a diagram. Mistakes are safe here. | Our electronics lab | One circuit in breakout view, then breadboard, then diagram view |
| 4 | Code | Code it in Python | Python, or the same program in blocks. Picture blocks from Grade R. | Our code editor | Python first, flip to blocks, then Junior picture blocks |
| 5 | Test | Test it in our simulator | The same program drives the real robot, so practice at home counts. | Our robot simulator | The lesson program on follow-the-line |
| 6 | Teach | Teach it with AI | The robot tunes its own turning, try by try. Nothing leaves your phone. | Our AI Lab | AI Lab tuner on the twisty line, try by try, best turn found |
| 7 | Compete | Take it to an event | Live times on the big screen, and every badge you earned along the way. | Event big screen | Big screen with timed runs, fades to black, the seven badges glow, then the logo |

**Behaviour**
- Step tabs 1–7 plus back and next buttons; the active tab has a gold outline. Autoplay advances after each loop; tapping stops autoplay.
- Badge row, in order: Cardboard Builder, Machine Explorer, I Can!, Python Reader, Robot Coder, AI Trainer, Builder level. Badges up to the current step are lit; later ones are grey.
- Videos: H.264 MP4, muted, `playsinline`, a poster frame each, lazy-loaded after the first. The 7 loops and posters are in the canvas assets and in `Home hero six loops reel.mp4` (about 65 s). For low data: posters only until tapped, and no autoplay when the device asks to save data.
- Loops are short and silent, with no text the reader must catch; the title and line carry the meaning.

## 3. The landing page, top to bottom (phone first; desktop 1280 shows the same blocks wider)

1. **Header** (`#061a1d`): logo and *Sign in*. Desktop adds a nav: Lessons · Code · Electronics · Machines · AI Lab.
2. **Hero** (flat `#09292e`). Gold chip *Free to register*. H1 *Build a robot from cardboard.* with *Code it on your phone.* in gold. Supporting line: *Engineers start with cardboard. Free lessons, labs and tools that take a learner from a cardboard base to code, AI and competitions.* Buttons: *Start free* (gold) and *See how it works* (outline; scrolls to the card). Then the hero card (§2), with no outline or separate background, so it sits in the hero. **Desktop:** text and card split 50/50 side by side.
3. **Petrol band**, four points with icons: *Low-cost phones* · *Works offline* · *Very little data* · *Built for CAPS* (Coding and Robotics, Grades R to 9, CAPS codes on every lesson).
4. **Inside the platform: "Real tools, built for any phone"**: four dark icon cards, no images, in this order: AI Lab · Code editor · Robot simulator · Electronics lab. Link: *See everything inside: Junior, Machines, Read to me, Stay safe online and more →*
5. **Badges: "Every step earns a badge. Collect them all."** (accent on the second sentence, in petrol). White background, larger badges. Desktop shows 7 in a row; phone a 3-column grid. Earned badges get a gold ring and a gold *Earned ✓* pill; the next one (AI Trainer) gets a dashed petrol ring and *Next*; locked ones (Builder level) are grey with *Coming up*. Under the grid is a featured strip (`#f2f7f7`) running the full width of the badge grid: the Featured Maker badge, *Earn badges. Share your build. Get featured.* and *Featured makers appear in our monthly newsletter, shown by school and team.* (see §5).
6. **Start here: "Who are you?"**, three doors: Learner *Build, code and earn badges* → Start learning · Parent *Learn together at home* → For families · Teacher *Teach CAPS Coding and Robotics. Ready-made CAPS lessons, printable sheets and teacher courses.* → For schools. Underneath: *Running an event? Organisers · Funding learners? Foundations.*
7. **For schools and teachers** (no SA-SAMS, no "free") and **For families and clubs** (*…your child's account and certificates stay with your family, even when they change school*).
8. **Learn your way: "From cardboard to innovation, one step at a time"**: a five-step staircase (Explorer, Builder, Maker, Innovator, Entrepreneur), shaded `#2a8296` to `#084b55`, 220 px high on desktop and 140 px on phone. The starter car sits bottom right inside Builder and the rhino bottom right inside Entrepreneur. On phone the level descriptions sit in a list under the stairs.
9. **Close** (ink): *Start free. Take your first step today.* *No kit to buy before you start. Works on the phone you already have.* Gold *Start free*.
10. **Footer** as today, plus the bottom menu on phone.

## 4. Rules

- CI tokens, the `Icon` component and i18n for every string; system fonts; Lucide icons; WCAG 2.2 AA on every text and background pair; touch targets ≥ 44 px.
- Say *brick-system compatible*, never the LEGO name; *micro:bit* in words only. No orange, no prices, no partner names, surnames, invented numbers or testimonials. The kit name *Sakha* may show: it is part of Robots For All (owner, 2026-12-27).
- No ranking of learners anywhere on the page.
- **Fix before build:** the "1" on the phone staircase is 2.9:1 (`#bfdadf` on `#2a8395`); use white or darken the first step to reach AA.

## 5. For the planning chat and the owner

**New items to queue**
1. **Starter car base printable template** (the step 1 outline, wheel slots, servo cutouts and holes) as a print-and-cut sheet. It is shown in the hero, so it must exist before going live.
2. **New badges** named in the card: Machine Explorer, Python Reader, AI Trainer and Builder level, plus lab, simulator and event badges and the Featured Maker badge. Check each against the badge wall and confirm or rename it. Only built badges may show *Earned*.
3. **Hero card component**: the 7-step player with the loops (§2).

**Decisions before going public**
1. **Machines Try it**: confirm the gear train topic and its values (as shown in step 2) are reviewed and final.
2. **"Featured maker" / maker of the month** in the monthly newsletter: the strip shows makers by school and team only, never children's names, because names in the newsletter wait for the lawyer. The owner and the lawyer confirm or the strip is removed. It must not become a ranking.
3. **Supporting line:** *Engineers start with cardboard* is approved (2026-12-25) and built as SL-1. This page uses it in the hero.
4. **Rhino on the staircase:** the rhino is a small icon, not the cut file. The rhino cut-file IP item stays the owner's call.
5. **AI Lab and Learn your way** are on the page as built (platform map v1.15 and v1.16). Update the marketing brief if either is switched off on the live site.

**Not in scope:** the 3D events film (internal only until the people look real); SA-SAMS sheets (may go behind a paywall).
