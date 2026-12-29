# Open-back rhino: handover to RaF Marketing

> **Version:** 1.0 · **Date:** 2026-12-28 · **Owner:** Rashid Ishmail · **From:** a Claude Code session, which stops here

**RaF Marketing takes over all of this work.** Please confirm you can open the zip, then start with "To do" below.

## What the owner asked for
1. The micro:bit was floating. Seat it upright in the breakout board, the same as on the car (`reference/car-seating.png`).
2. Lower the rhino's sides so both boards are easy to see.
3. Use the polished finish of `reference/group-scene-original.png`.
4. Remove the rhino's base: it stands directly on the floor.
5. Put this rhino in the group scene.
6. **Keep the Sakha name on the tower's base. Sakha is part of Robots For All.**

## What is done
- `renders/group-scene.png`: the group with the new rhino. `renders/rhino-hero.png`, `rhino-side.png`, `rhino-back.png`: the rhino alone. All 1920 × 1080.
- `model/rhino-floor.blend`: the current rhino, no base (Blender 5.0). `model/rhino-on-base.blend`: the earlier version on a petrol base without a name.
- Private review page: https://claude.ai/artifact/5iCsARoAdDzpA3Fg7KTLJB

## Know before you use it
- **The rhino is a rebuild** from photos and the reference render, not the original rhino model, which this session did not have. Small details differ.
- **The group scene is an edited picture**, not a full 3D render: the rhino was placed into the original image. It works only at that angle and size.
- **Body size is 104 × 116 mm**, larger than the 70 × 90 × 35 mm paper box, so the car's driver board fits across it. Sides go from 50 mm at the collar to about 26 mm at the back.
- **Driver board size (88 × 57 mm) is from memory.** Measure the real board before making a cut file.
- **The paper rhino's own breakout (SY-127)** holds the micro:bit in line with the board, not upright. A real upright build needs a board with an upward-facing slot.
- The legs are fixed: this is a display model. The walking version is in "Rhino Walker: Build, Wiring and Code Guide": https://claude.ai/artifact/CAkbeZcZGruoaeDohASHw4
- **Battery safety:** in the photos the bare red and black ends of the Ni-Cd packs touch or nearly touch. The owner was told to tape each end separately.

## To do
1. Make the same changes to the original rhino model (upright micro:bit, lowered sides, no base), or adopt `rhino-floor.blend`.
2. Render the full group in 3D with the real tower and small robot models, to replace the edited picture.
3. Owner: confirm the rhino's slots and folds are your own. Until then its cut file stays out of the pack (kit design rules, section 5).
4. Owner: add "Sakha" to the trade mark search, which covers only "Robots For All" now.

## The rule change in the repo
"Never show the kit's working name" was wrong. Kit design rules (v0.4), the brand guide, the landing page hand-off and spec, the newsletter checklist and `CLAUDE.md` (v1.31) now say Sakha may show. This is commit `2aaf8e5` on branch `claude/brave-clarke-da17y7`. **It is not on `main` yet**, so it needs a pull request. No renders or models are in the repo.

## Rebuilding the pictures (optional)
`model/rhino3.py` builds and renders the rhino with Blender's Python module: `python rhino3.py 32 100 hero <output folder>` (views: `hero`, `side`, `back`, `group`). `model/comp.py` places it in the group picture; its file paths need changing first.
