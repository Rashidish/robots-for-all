# Spec: Board care first, and lab orientation videos

> **Version:** 0.1 · **Date:** 2026-12-17 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-17, planning chat)
> Builds on: Electronics (`docs/specs/electronics.md`, *Microcontroller basics* `p2-mcu-01`), the electronics lab, How-to guides (`docs/specs/guides.md`, *Lab basics* GD-8), Junior tab, access and profile (5 free tries), inventory, the kit line and Robot parts next, Voice.

## 1. Purpose

Most broken boards in schools die from handling: shorts, wrong power, static, bent pins, torn USB ports, water, and lithium cells treated badly. Every learner learns to look after their board **before** any code or electronics, and short orientation videos show each lab at a glance.

## 2. Owner decisions (2026-12-17)

- **Board care is the first lesson for everyone** before any code or electronics.
- **Orientation videos of the labs,** made with marketing.

## 3. Board care

| ID | Requirement |
|---|---|
| BC-1 | **Electronics topic *Look after your board*** (same format: How it works, Red flags, Do this instead, If it already happened): static (touch metal first, hold by the edges, keep it in its bag; worst in dry Highveld winters, on carpet and nylon); shorts (loose wires and clips, metal desks, foil); power and polarity (never more than the board takes, batteries the right way round); cables (pull the plug, not the cable); storage and water; **lithium cell safety** (charging only with the right charger, never when swollen, hot or damaged, how to store, carry and dispose of cells). Picture without words, history fact, CAPS codes. |
| BC-2 | **Lesson *Board care*** (`p2-care-01`), short, before every other hardware, coding and lab lesson, with checks that tick as the learner answers; the **Board Keeper** badge. Junior: a picture version at the start of the Junior *Code* tile (hands on the table, hold the edges, back in the bag). |
| BC-3 | **The order for everyone, enforced:** 1 *Board care*, 2 *Microcontroller basics*, 3 *Lab basics*, then coding and electronics lessons. Signed in or in the 5 free tries, a coding, lab or hardware lesson does not open until *Board care* is done (on this profile, or on this device in try mode); *Microcontroller basics* and *Lab basics* stay strong suggestions as today. A teacher can mark *Board care* done for a class that did it on paper; an adult can choose *I've done this before* and pass a 3-question check instead. |
| BC-4 | **Classroom poster and checklist** (printable A4/A3, pictures with numbered callouts): start of lesson (count boards out, check bags and batteries) and end of lesson (count boards in, every board in its bag, batteries out, report anything broken). |
| BC-5 | **Kit additions** (kit design rules, parts catalogue): an anti-static bag per board; a laser-cut acrylic case for the micro:bit and the motor board that protects the pins; an insulated battery holder; a storage box with a slot per board. Added to the Sakha kit's parts list and the class kit. |
| BC-6 | **The lab and simulator warn:** wiring a short, reversing a battery or exceeding a board's voltage shows *This would damage a real board* with the reason and a link to the topic, so the mistake is made on screen, not on hardware. |
| BC-7 | **Inventory care check:** the stock take (inventory IN-10) adds bag, case and battery condition; *broken* asks a reason (short, power, static, dropped, water, cable, unknown) so we learn what breaks boards and improve the kit (counts only in reports). |
| BC-8 | **Teacher notes:** what to do with a swollen or hot cell (stop, move it to a non-flammable surface outdoors, never charge it again), where to recycle cells and boards, and how to check boards at the start of term. |

## 4. Orientation videos

| ID | Requirement |
|---|---|
| OV-1 | **One short video per lab and for Board care:** electronics lab, simulator, code editor, Board care; 60–90 seconds each. |
| OV-2 | **Light and our own:** about 2–5 MB each (480p, efficient codec), served from our own domain (no outside video player), tap to play, never autoplay, can be saved for offline use; counted in the page's data budget only when played. |
| OV-3 | **Captions** (English first, home languages later) and a spoken track in line with Voice; a text transcript below the video. |
| OV-4 | **One script:** the video follows the same steps and words as the first-time tour and the cheat sheet (guides GD-3, GD-9), so all three teach the same thing. |
| OV-5 | **The picture-and-text guide stays the default;** the video is an optional extra for those who can afford the data. |
| OV-6 | **No children's faces:** hands and screens only (brand and child-safety rules); no real names, no school logos without permission. |
| OV-7 | **Made by RaF Marketing** from the script, after the breakout-view wiring fix (EL-FIX-1) and the guides (GD-a, GD-b) are built, so the screens shown don't change; reviewed in the back office like other content before it goes live. A longer marketing version for social media and funders lives outside the platform. |

## 5. Acceptance criteria

1. A new learner opening a coding lesson is sent to *Board care* first; after it, the coding lesson opens.
2. A teacher marks *Board care* done for a class; the class's learners can open coding lessons.
3. In the lab, connecting 5 V across a micro:bit pin shows *This would damage a real board* with the reason.
4. The stock take asks for bag, case and battery condition; a broken board asks for a reason.
5. Each orientation video is under 5 MB, has captions and a transcript, and does not autoplay.

## 6. Work plan (queued in `docs/next.md`)

- BC-a: the topic, the lesson and badge, the enforced order, the poster (BC-1 to BC-4, BC-8).
- BC-b: lab and simulator warnings, the inventory care check (BC-6, BC-7).
- BC-c: kit additions in the parts catalogue and kit lists (BC-5).
- OV-a: the video player and rules (OV-1 to OV-6), ready for RaF Marketing's videos (OV-7).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-17 | First draft from the planning chat (owner, 2026-12-17) |
