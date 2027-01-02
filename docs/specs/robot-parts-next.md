# Spec: Robot parts, next steps (kit lists, more topics, robot recipes, Junior part cards)

> **Version:** 0.12 · **Date:** 2027-01-01 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-29: all recommendations)
> Depends on: Machines (`docs/specs/machines.md`), Electronics (`docs/specs/electronics.md`), lesson format (ADR-0004, CLAUDE.md §6), CAPS reference (`docs/specs/caps-reference.md`, `docs/caps-senior-codes.md` Table 2-9), Junior (`docs/specs/junior.md`), M5 classes, the back-office review flow.
> Build after the Electronics section in `docs/next.md`.

## 1. Purpose

Machines and Electronics explain each part. Three things are still missing:
1. **What it costs and what to buy.** Cost is what stops most teachers, and every lesson already lists its parts but gives no total and no class view.
2. **How parts combine.** A learner sees a crank and a motor separately, but never the "recipe" that makes them a walking rhino.
3. **Parts for the youngest.** Grades R–2 have CAPS R.3 (a robot is made of parts) but no part pictures pitched at them.

**Owner decisions (2026-11-29), all as recommended**
1. **Kit lists** use **price ranges in one dated file**, not live shop prices.
2. **Class kits** are included: one shopping list for a whole class, with shared tools counted per group.
3. **Junior part cards** come **after the Electronics section** is built.
4. **Robot recipes** are part of this work, not left for Phase 3.
5. **Order:** kit lists → more topics → recipes → Junior part cards.

**Assumption challenged: live prices from shops.** They need shop partners, change weekly and go stale offline. A dated range ("R15–R25, checked 2026-11") is honest enough for planning, costs nothing to keep, and works offline. Live prices can come with the kit store.

## 2. Kit lists

### 2.1 The parts catalogue
- **One file**, `content/parts/catalogue.json`: every buyable part once, with an id, its words through i18n (`part_<id>_name`), a **price range in rand** (`zar: [15, 25]`), the date it was checked, **how it is shared** (`per: learner | group | class`), and an optional Machines or Electronics topic id.
- Stand-ins (cereal-box card, straws, bottle tops) are parts too, at **R0**.
- The build fails on a lesson part that names an unknown catalogue id, and warns on prices older than 12 months.
- Edited in the back office, **Shop → Price list** (§2.5), through the usual review flow (a change is a pull request).
- **Servos, motors and sensors (CAT-a, 2027-01-01; research `docs/parts-servos-sensors.md`):** ids may hold digits after the first word (`ultrasonic-3v`). Optional `tier` (`class` | `optional` | `advanced` | `avoid`: class kits stay cheap) and `microbit` (`yes` | `i2c` | `no`: a part that sends 5 V back is `no`, and a part to `avoid` must say `no`). AI-sourced entries carry `ai_generated: true` and `reviewed_by` (null until a person marks them **checked** in Shop → Price list); until then they show on the drafts preview only, and a published lesson may not name one. A lesson for the micro:bit (its `controllers`) may not name a part with `microbit: "no"`. Entries without `reviewed_by` were checked when their pull request was reviewed.

### 2.5 Back office: Shop → Price list (owner request, 2026-11-29)
- **Who:** the **shop manager** role (back-office spec §3); owners and super admins too. A **reviewer** approves each change, as for content.
- **The list:** every catalogue part with its price range, how it's shared, the date checked, its linked topic, and a **"due for a price check"** mark when the date is over 12 months old. Filters: due, family, topic, R0 stand-ins.
- **Add a part:** name (English, plus translations later), price range in rand, how it's shared (learner, group, class), voltage for electrical parts, adult help yes or no, linked Machines or Electronics topic, the source checked (shop or supplier name, no prices copied from a supplier's page wholesale).
- **Update prices:** edit one part, or **upload a price list** (CSV: part id, low, high, date checked); the screen shows every change side by side before saving, and rejects unknown ids, a low above a high, or a date in the future.
- **Retire a part:** only when no lesson, topic or recipe uses it; otherwise the screen lists what still uses it.
- **Saving** opens one pull request with the catalogue change; CI runs the build checks (§2.4: voltages, coin cells, LiPo); a reviewer approves; the site updates on merge. Every change is in the audit log.
- **No supplier logins, no live prices, no money** in this screen: those come with the kit store.

### 2.2 In each lesson: "What you need"
- A lesson's `parts` entries may name a catalogue id (`part: dc-motor`); free-text parts still work, with no price.
- The lesson shows **"What you need"**: each part with its stand-in, then two totals: **"R0–R10 with stand-ins · R150–R220 with real parts"**.
- Machines and Electronics parts the lesson uses (`machines`, `electronics`) appear here too when they map to a catalogue part, so nothing is listed twice.
- It prints with the handbook and works offline.

### 2.3 Class kit
- On any lesson, or on a set of lessons (a term plan), a teacher taps **Make a class kit**, enters the number of learners and the group size (default 4).
- The kit counts each part by how it's shared: per learner × learners, per group × groups, per class × 1. It shows totals with stand-ins and with real parts, and prints as one shopping list (A4, 360 px on screen).
- Works without an account; a signed-in teacher can use their class size.
- Feeds impact reporting later as an anonymous count ("class kits made"), if the owner wants it as a measure.

### 2.4 Safety in lists
- Electrical parts in the catalogue are battery-only, 3–6 V; the build fails on a catalogue part with a higher voltage, a coin or button cell, or a LiPo battery outside the Senior Phase (`electronics.md` §8).
- Tools that need an adult (craft knife, glue gun, skewers) are marked, and the class kit repeats the adult-help note.

### 2.6 Where to buy: links to online shops (owner decision, 2026-11-30)

The kit store itself is a later spec. For now, every list can **link out to online shops**:

- **Shops list:** `content/parts/stores.json` names each shop once: name, web address, kind (`robots-for-all` for our own shop, `partner` for agreed partners such as a kit supplier, `general` for other shops), and the date it was checked. Edited in **Shop → Price list** (§2.5) and reviewed like content.
- **The Robots For All shop** is listed first when it exists, at **`robotsforall.co.za`**. Today that domain redirects to `robotsforall.org.za` (`docs/deploy.md` §4); pointing it at a shop is an **owner action** that changes the redirect, and the shop is a separate site, run by the entity that sells kits. The learning site stays on `robotsforall.org.za` with no shop code, payments or trackers on it.
- **Buy links per part:** each catalogue part may list links to the same part at one or more shops (shop, address, date checked). The build fails on a link to a shop not in the shops list.
- **On screen:** "What you need" and the class kit show **Where to buy** next to each part and for the whole list. Tapping it shows the shops for that part, each marked **"Leaves Robots For All · uses data · prices may differ"**. Parts with an R0 stand-in say so first.
- **Adults only:** Where to buy shows to teachers, coaches, parents and adult learners, and on printed teacher pages, never in a child's learner view.
- **No tracking:** links are plain web addresses. No referral or affiliate codes, cookies or click counts with ids; the anonymous counter (impact reporting §4.2) may count **how often** Where to buy is opened per part, with no ids. Affiliate deals, if any, are an owner decision for the funding model.
- **Checking links:** a monthly back-office check lists links that no longer open, for the shop manager to fix or remove.

## 3. More topics

Add a topic only when a lesson uses it or CAPS names it.

| Library | New topics (id) | Why |
|---|---|---|
| Electronics, 👀 senses | `pir-sensor`, `moisture-sensor`, `temp-humidity-sensor`, `ir-proximity-sensor` | Senior Phase CAPS Table 2-9 |
| Electronics, 💪 muscles | `relay` (battery loads only, never mains), `neopixel`, `water-pump` | Table 2-9 |
| Electronics, 🔌 nerves | `breakout-board` | Table 2-9 (Grades 8–9) |
| Machines, gears | `worm-gear` (big slowdown, won't turn backwards), `ratchet` (one-way motion) | Common in robot builds; needed by recipes |
| Machines, linkages | `universal-joint`, `scissor-lift` | Recipes and Phase 3 projects |
| Machines, cams and cranks | `geneva-wheel` (stop-start motion) | Recipes |

Each topic is AI-drafted, has a picture with no words and a stand-in, is tagged with CAPS codes for its grades, and is marked `in_review`. Each is linked to a catalogue part.

## 4. Robot recipes

### 4.1 What a recipe is
A recipe shows how parts combine into a working robot: **rhino walker = crank + linkage + DC motor + battery pack + switch**.

- One file per recipe, `content/recipes/<id>/recipe.json` plus `picture.svg` (no words, numbered callouts):
  - `parts`: Machines and Electronics topic ids, each with its callout number and its job in this robot ("turns the motor's spin into a step");
  - `lessons`: the lessons that build it; `phase`, `grades`, `caps`;
  - `status`, `ai_generated`, `reviewed_by`.
- Words through i18n, translatable like topics.

### 4.2 Where recipes appear
- A **Recipes** section at the top of both the Machines and Electronics libraries ("Robots and how they're made"). The library's **grades drop-down** sits directly under that heading and its line, and filters the recipes as well as the topics (RP-6, owner review 2026-12-03).
- **Recipe pages** at `/recipes/<id>/`: the picture; each numbered part opening its card (the same dialog as "Parts in this robot"); the lessons that build it; and the kit list for the whole robot (§2).
- **On each topic page:** "Used in these robots".
- **Electronics maps:** the two-wheel car and rhino collar maps link to their recipes.
- **Phase 3 (Integrate):** projects start from a recipe and ask the learner to change one part ("swap the crank for a cam: what happens?"), which is the design step in CAPS R.5.

### 4.3 Starting recipes
Five, from robots our lessons already build:
- the waving rhino (crank, bushing, collar);
- the two-wheel car (micro:bit, motor driver, two DC motors, battery pack, wheels and axles);
- the line follower (the car plus two light sensors);
- the rhino tracker collar (micro:bit, temperature sensor, radio, battery pack, with no motors);
- the gear-train crane (gear train, idler, crank, pulley).

## 5. Junior part cards (after Electronics)

- **Eight cards** for Grades R–2: wheel, lever, gear, spring, battery, light, motor, button.
- Each card has a big picture with no words, made by simplifying the topic picture; a "find it at home" picture (a door handle is a lever); and a tap that plays a ready-made sound.
- Shown on the Junior page as **"Robot parts"**, and in Junior lessons on CAPS R.3 (from Grade 1; R.3 is N/A in Grade R, so Grade R uses them for talk only, untagged).
- No reading needed. Sounds are ready-made, never recorded.

## 6. Non-functional requirements

- **Size:** a lesson's "What you need" adds under 6 KB; recipe pages under 60 KB compressed excluding pictures; the class kit is one small island under 8 KB of JavaScript.
- **360 px**, WCAG 2.2 AA, offline, i18n, as for Machines.
- **No new dependencies.**

## 7. Security, privacy and child safety

- **No new personal data.** A class kit uses a number the teacher types (or their class size); nothing is stored about learners.
- **Electrical safety** is checked in the catalogue (§2.4) and in recipes: a recipe's electrical parts must all be battery, low-voltage parts.
- **AI-drafted** topics, recipes and catalogue entries are published only after review.
- **Threat notes:** content-only, plus a calculator in the browser. The risks are wrong prices (dated ranges, review) and unsafe parts (build checks).

## 8. Acceptance criteria

- [ ] A lesson with catalogue parts shows "What you need" with both totals; it prints and works offline (e2e).
- [ ] A class kit for 30 learners in groups of 4 counts learner, group and class parts correctly (unit) and prints (e2e).
- [ ] The build fails on an unknown part id, a part over 6 V, a coin cell, or a LiPo part below Grade 7 (unit).
- [ ] Recipe pages show numbered parts that open their cards, the building lessons and the kit; topic pages show "Used in these robots" (e2e).
- [ ] Junior part cards show and play their sounds at 360 px, without reading (e2e).
- [ ] People checks (test plan): prices checked in a South African shop or online store; recipes reviewed; Junior cards tried with Grade R–2 learners.

## 9. Work plan

One PR per step; ⏸ marks a stop for review.

1. **RP-1: catalogue and "What you need"** (§2.1, §2.2, §2.4): `content/parts/catalogue.json`, the build checks, the lesson section; parts ids added to existing lessons; back-office editing.
   - Part 1 built (2026-11-30): `content/parts/catalogue.json` (39 parts, AI-estimated rand ranges dated 2026-11-30, marked "check in two shops"), checks at build (unknown ids, over 6 V, coin or button cells, LiPo below Grade 7 fail; prices over 12 months warn), 127 lesson parts in 31 lessons named by catalogue id, and "You will need" with each part's price and the two totals (a stand-in counts as R0). Topics add a part only through one obvious link per topic. Part 2 built (2026-11-30): the back office's **Shop → Price list** (§2.5) at `/shop/` for shop managers, owners and super admins: the list with "due for a check" and filters, one-part price changes, a CSV price list shown side by side before saving, add a part (English name into `en.json`), retire a part (refused while a lesson names it; recipes join the check with RP-4). Each save runs the build's catalogue checks, opens one pull request and is written to the audit log. The catalogue checks moved to `packages/settings/src/parts.ts` so the site and the back office share them.
2. **RP-2: class kit** (§2.3).
   - Built (2026-11-30): `/kit/` (and `/zu/kit/`), opened from "Make a class kit" on every lesson and "Make a class kit for several lessons" on the lessons list. Lessons by phase, learners (default 30) and group size (default 4); the chosen lessons stay in the address so a list can be shared. Counting (`apps/web/src/parts/kit.ts`): per learner × learners, per group × groups (rounded up), per class × 1; across several lessons, materials and small parts add up, while consumables, tools and electronics last the term, so the kit needs the most any one lesson uses. Totals with stand-ins and with real parts, the adult-help note for marked parts, free-text things listed once without a price, and a print layout with the lessons named. A signed-in teacher (accounts on) can pick a class to use its size (a count only). Works offline after one visit. The AA battery is now counted per group (it goes in the group's battery holder). No "class kits made" count yet: that waits for the owner's choice in impact reporting.
   - **RP-2b: Where to buy** built (2026-12-02, §2.6): `content/parts/stores.json` (each shop once, with `ai_generated` and `reviewed_by`) and `buy` links on catalogue parts. The build fails on a link to a shop not in the list, a link that isn't https, isn't on the shop's own site, or carries a referral, affiliate or tracking code (`utm_…`, `ref`, `aff`, `tag`…), and on two links to one shop. A shop shows on the live site only once a person marks it checked; the drafts preview shows AI-drafted shops marked "shop not yet checked". "What you need" and the class kit show **Where to buy** per part (a free stand-in named first) and **Where to buy everything on this list**, each shop marked "Leaves Robots For All · uses data · prices may differ"; plain links, `rel="external noopener"`, the site's no-referrer policy. Adults only: hidden while a child's learner session is active on the phone (ADR-0013), shown to everyone else. Back office: **Shop → Shops and Where to buy** (`/shop/stores/`): add, check or remove a shop (refused while parts link to it), add, change or remove a part's link, each as a reviewed pull request in the audit log; **Check every link now** opens each address once and lists broken ones (and ones the shop refused to have checked), logged as `shop.links_checked`. The monthly rhythm is the shop manager's (test plan); no reminder or scheduled run yet. Starting list (owner, 2026-12-02: start with the tools plus an AI-drafted list): eight South African shops (Communica, Micro Robotics, DIYElectronics, PiShop, PNA, Makro, Takealot, Builders), AI-drafted, linking to each shop's home page, unchecked. The anonymous "Where to buy opened" count waits for the print counter (impact reporting IR-2).
3. **RP-3: more topics** (§3): 8 Electronics topics and 5 Machines topics, `in_review`, each with a catalogue part.
   - **RP-3: more topics** built (2026-12-02, §3): Electronics `pir-sensor`, `moisture-sensor`, `temp-humidity-sensor`, `ir-proximity-sensor` (👀 senses), `relay`, `neopixel`, `water-pump` (💪 muscles) and `breakout-board` (🔌 nerves); Machines `worm-gear`, `ratchet` (gears), `universal-joint`, `scissor-lift` (linkages) and `geneva-wheel` (cams and cranks). Each is AI-drafted and `in_review`, with a wordless picture (numbered callouts only), at least one stand-in, a "From history" fact and grades from CAPS Table 2-9 (the Senior Phase parts in Grades 7–9; the humidity sensor from Grade 6, worm gear, ratchet and scissor lift from Grade 6 with the gears and linkages of RS.6.3–6.4). **CAPS codes on every topic:** `caps` is now part of the shared topic format (Machines too), and takes the draft Grades 4–6 codes (`RS.6.3`) or the gazetted Senior Phase codes (`R.3`, `D.7`); the build reads each code with the topic's grades (a Grade 6 code needs Grade 6, a Senior code needs a grade from 7 to 9). Safety: the relay switches battery loads of 6 V or less only, never mains, with an adult checking the wiring; the water pump runs from its own batteries through a motor driver or relay, with the micro:bit and batteries kept dry on a tray. **Catalogue:** ten new parts, each linked to its topic (PIR sensor, soil moisture sensor, temperature and humidity sensor, IR proximity sensor, relay module, NeoPixel strip, water pump, worm and gear set, cable tie for the ratchet, universal joint), AI-estimated prices dated 2026-12-02 and Where to buy links to the drafted shops; the breakout board, ice-cream stick and thick card now link to `breakout-board`, `scissor-lift` and `geneva-wheel`. No lessons use the new topics yet (recipes, RP-4). isiZulu: part names drafted; the topics themselves are English until translated.
4. **RP-4: recipes** (§4): format, pages, the Recipes section, "Used in these robots", map links, the 5 starting recipes (`in_review`).
   - **RP-4: recipes** built (2026-12-02, §4): `content/recipes/<id>/recipe.json` (facts: `phase`, `grades`, `caps`, `parts` as topic, callout number and `qty`, `lessons`, `maps`, review fields) and `picture.svg` (numbered callouts only). The words (name, about, picture description, each part's job, and the "Change one part" question) are i18n keys `recipe_<id>_name`, `_about`, `_alt`, `_swap` and `_job_<topic>` in `content/i18n`, so they translate with the site; recipe ids are letters only for that reason. The build fails on a missing topic, lesson, map or English word, a topic listed twice, callouts in the picture that don't match the parts, words in the picture, CAPS codes that don't fit the grades, or a published recipe without `reviewed_by`. **Where they show:** "Robots and how they're made" at the top of the Machines and Electronics libraries; `/recipes/<id>/` (and `/zu/…`) with the picture, the numbered parts and their jobs (each opens its topic card), the lessons that build it (those in the build), **What you need for the whole robot** (each part's catalogue part × the number needed, with prices, the total and Where to buy, plus "Make a class kit" for its lessons) and **Change one part**, the CAPS R.5 design step that Phase 3 projects start from; "Used in these robots" on topic pages; "How it's made: …" under the two-wheel car and rhino collar maps. **Starting recipes** (AI-drafted, `in_review`, words in English and draft isiZulu): waving rhino (crank, bushing, collar), two-wheel car, line follower (the car plus two light sensors), rhino tracker collar (two micro:bits, temperature sensor, radio, battery pack) and gear-train crane (gear train, crank, pulley, bushing). Not yet: recipes in the back office's review flow and withdrawn list (they're reviewed in their pull request for now), and Phase 3 lessons naming their recipe.
5. **RP-5: Junior part cards** (§5).
   - Built (2026-12-02): `content/junior/parts/cards.json`: the eight cards (wheel, lever, gear, spring, battery, light, motor, button), each linked to its topic (`wheel-and-axle`, `lever`, `gear-train`, `spring`, `battery-pack`, `led`, `dc-motor`, `button`), with a simplified wordless picture of the part, a "find it at home" picture (a wheelbarrow, a door handle, an egg beater, a clothes peg, a TV remote, a torch, a fan, a doorbell) and a ready-made sound made by the browser (roll, click, ratchet, boing, hum, ding, whirr, press). AI-drafted and `in_review`: shown on the drafts preview, not on the live site until a person publishes them. A tap plays the sound, then says the part's name and the home sentence (one voice at a time, junior-stories S-10); screen readers hear the same words. The cards have their own page, `/code/junior/parts/` (9 KB, budget 15 KB), linked from Junior with a big ⚙️ **Robot parts** link, so the mission page stays within its 46 KB budget; Junior lessons tagged R.3 (`j-build-01`, `j-helpers-01`) show the cards inline. Build checks: the eight cards in order, a topic that exists, a known sound, plain SVG paths with colours (no words), and the words in `en.json`. isiZulu names and sentences drafted.
5. ⏸ **Owner review** of prices, new topics and recipes: approved 2026-12-03, with one fix (RP-6).
   - **RP-6: grades filter under the recipes intro** built (2026-12-03): the drop-down moved from above the topics to directly under "Robots and how they're made" and its line, on both libraries; it keeps filtering the topics and now also hides recipes for other grades. Without recipes it stays above the topics. Browser test at 360 px on both pages.
6. **RP-5: Junior part cards** (§5).

## 10. AI · 11. Revenue · 12. Risks · 13. Owner actions

**AI**
- Drafts topics, recipes and catalogue entries (reviewed).
- The M6 helper can answer "what can I use instead of a DC motor?" from the catalogue stand-ins.

**Revenue**
- The catalogue and class kits are the kit store's shopping basket later; a school buying a term's class kit is the natural first sale.
- Core lists stay free.

**Risks**
- **Prices go stale.** Mitigation: dated ranges, a build warning at 12 months, the owner's yearly price check.
- **Too many topics.** Mitigation: the "a lesson or CAPS needs it" rule.
- **Recipes drift from the lessons.** Mitigation: recipes link lessons, and the build checks both exist.

**Owner actions**
- A yearly price check (people check in the test plan).
- Review the new topics and recipes at the stop.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version: kit lists with dated price ranges, class kits, 13 more topics, robot recipes, Junior part cards after Electronics; approved |
| 0.2 | 2026-11-29 | Owner request: back-office Shop → Price list to add parts and update prices (one part or a CSV price list), reviewed like content (§2.5) |
| 0.3 | 2026-11-30 | Owner: Where to buy: kit lists link to online shops (our own shop at robotsforall.co.za when it exists, partners, others); shops list, adults only, no tracking (§2.6) |
| 0.4 | 2026-11-30 | RP-1 part 1 built: the catalogue, its checks and "You will need" with both totals |
| 0.5 | 2026-11-30 | RP-1 part 2 built: Shop → Price list in the back office |
| 0.6 | 2026-11-30 | RP-2 built: the class kit |
| 0.7 | 2026-12-02 | RP-2b built: Where to buy |
| 0.8 | 2026-12-02 | RP-3 built: 13 more topics, CAPS codes on every topic |
| 0.9 | 2026-12-02 | RP-4 built: robot recipes |
| 0.10 | 2026-12-03 | Owner review approved; RP-6 built: the grades filter under the recipes heading |
| 0.11 | 2026-12-24 | Modules MOD-g4o: Where to buy (§2.6) and class kits (§2.3) follow their modules' site switches (`where_to_buy`, `class_kits`, both on); off, no shop links are shown, or `/kit/` says so and its links go |
| 0.12 | 2027-01-01 | CAT-a built: 27 servos, motors and sensors from the planning chat's research, `tier` and `microbit` fields, AI-sourced parts shown only once checked in Shop → Price list (§2.1) |
