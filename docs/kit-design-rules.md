# Kit design rules (Cardboard to Innovation platform)

> **Version:** 0.4 · **Date:** 2026-12-27 · **Owner:** Rashid Ishmail
> From the handover of the *Funder renders* chat (CAD, renders and IP), 2026-12-06. That chat builds 3D models, photo-real funder images and cut files from decisions made here or by the owner; it makes no product decisions. **It also handles marketing and presentations** (owner, 2026-12-06). To hand work to it: send a decision, sketch or template photo; it models and renders it and updates the CAD files, legal notices and the zip.

## 1. What exists (held by the owner in `Robots_For_All_funder_renders.zip`)

- **17 renders**, 1920×1080, each branded ("Robots For All" wordmark, caption, © line) and clean (no text, for slides): hero; Starter car, Standard spider walker, Advanced explorer on legs; conservation station; grid close-up, flat-pack sheets, kit in a box; hybrid robot (2 views); cardboard ranger jeep and a split-pin close-up; square, rectangle, triangle and cross platforms; patrol drone.
- **CAD:** STEP and STL for every model and part; DXF laser-cut files (600 × 400 mm MDF sheet, 300 × 200 mm acrylic sheet, each part on its own).
- **LEGAL folder:** copyright notice, terms of use, third-party notices, dated creation record.
- **Copyright & IP assessment for South Africa:** https://claude.ai/artifact/CZQQtYZ7dTpjq4xvMrKM6X
- None of these files are in this repo. Upload them here only when a spec needs them (for example pictures for the parts catalogue or recipes).

## 2. Fixed design rules (keep to them)

| Rule | Value |
|---|---|
| Platform material | Laser-cut **3 mm MDF** |
| Grid | **4.8 mm holes on an 8 mm brick-compatible grid** |
| Round base | **168 mm** across; **20 mm centre hole**; a ring of **six M3 standoff holes at r76**; **wheel slots at ±63 mm**; **four diagonal servo slots** |
| Other shapes | Square, rectangle, triangle, cross and **X** (280 mm span on the diagonals, 88 mm arms over a Ø180 round core, drive-wheel slots in the core, a servo slot near each arm end) keep the same centre hole, ring and grid, so **any shape stacks with any other** |
| Bases | Stay **full MDF**. Brick parts plug into the base; they never replace it |
| Standard parts | **Robotbit** board, **TT motors** in aluminium brackets, **acrylic** hubs and servo arms, **MDF wheels with rubber bands**, **SG90 servos** |

**Boards reviewed:** KidsUno and the Keyestudio EASY Plug Shield are **not recommended** for robots. For brick schools the recommendation is the Robotbit with its brick-compatible base plus KittenBot's brick modules, as a **premium add-on**. Prices still need replacing with AliExpress or Alibaba prices in rand (parts catalogue rule: dated rand ranges).

## 3. Wording and branding (public text, renders, site and print)

- Branding: **"Robots For All"** and its own kit name, **"Sakha"** (owner, 2026-12-27: Sakha is part of Robots For All). No other logos on renders.
- Say **"brick-system compatible"**, never "LEGO".
- **"micro:bit"** may be used as a word; **never its logo**.
- (CLAUDE.md §10.) The build check `scripts/brand-words.test.ts` (BRAND-1) fails if learner-facing content, translations or site pages say "LEGO", or if a micro:bit logo file is served. The on-screen micro:bit draws a plain touch pad where the real board has its logo (`scripts/neutral-logo.mjs`, applied when the simulator is built; build rfa9).

## 4. Rights

- Kit designs, CAD files and renders: **© 2026 Rashid Ishmail, all rights reserved**, for **funder evaluation only** until the owner decides on school licensing.
- **Open question for the owner:** the platform's principle is "open where possible" (CLAUDE.md §2.8), and community projects are shared under CC BY-SA and MIT. The kit designs are deliberately not open yet. Decide whether, when and how they are licensed to schools (for example free for schools to cut, with the designs kept © for commercial kit sales). This sits with the funding model.

**Commercial leg (owner, 2026-12-06):** the platform may also form part of a commercial offer on `robotsforall.co.za` (already planned as the shop's address), sold to schools, funders, parents, clubs and others: kits, and possibly paid services on top of the free core (CLAUDE.md §2.6: core learning stays free). What is sold and how is decided with the funding model.

## 5. Open items

1. **Rhino cut file:** the owner says it was only *inspired* by the "Cardboard Robots" dog, but the printed v4 fit-check sheet says the slots and fold positions "follow the dog manual". Until those positions are confirmed as the owner's own, the rhino cut file stays **out of the pack**.
2. **Before public launch:** decide on **registering the base designs** (file within 6 months of first public release), run a **CIPC trade mark search** for "Robots For All", and get **parent consent** before publishing learner work (already built behind switches in the platform). See `docs/legal/lawyer-review.md` §3.1.
3. **Board prices** in rand from AliExpress or Alibaba (§2).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | First version from the Funder renders chat's handover |
| 0.2 | 2026-12-06 | Owner: the renders chat also does marketing and presentations; the commercial leg on robotsforall.co.za |
| 0.3 | 2026-12-06 | X shape added (marketing chat's CI v1.1); renders use teal and sunflower gold acrylic, orange optional |
| 0.4 | 2026-12-27 | Owner: Sakha is part of Robots For All and may show on renders, kit pictures and public pages (§3) |
