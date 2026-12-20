# Spec: Board care first, Meet your board, and lab orientation videos

> **Version:** 0.18 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-17, planning chat)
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
| BC-3 | **The order for everyone, enforced:** 1 *Board care*, 2 *Microcontroller basics*, 3 *Meet your board* (MB-1), 4 *Lab basics*, then coding and electronics lessons. Signed in or in the 5 free tries, a coding, lab or hardware lesson does not open until *Board care* is done (on this profile, or on this device in try mode); *Microcontroller basics*, *Meet your board* and *Lab basics* stay strong suggestions as today. A teacher can mark *Board care* done for a class that did it on paper; an adult can choose *I've done this before* and pass a 3-question check instead. |
| BC-4 | **Classroom poster and checklist** (printable A4/A3, pictures with numbered callouts): start of lesson (count boards out, check bags and batteries) and end of lesson (count boards in, every board in its bag, batteries out, report anything broken). |
| BC-5 | **Kit additions** (kit design rules, parts catalogue): an anti-static bag per board; a laser-cut acrylic case for the micro:bit and the motor board that protects the pins; an insulated battery holder; a storage box with a slot per board. Added to the Sakha kit's parts list and the class kit. |
| BC-6 | **The lab and simulator warn:** wiring a short, reversing a battery or exceeding a board's voltage shows *This would damage a real board* with the reason and a link to the topic, so the mistake is made on screen, not on hardware. |
| BC-7 | **Inventory care check:** the stock take (inventory IN-10) adds bag, case and battery condition; *broken* asks a reason (short, power, static, dropped, water, cable, unknown) so we learn what breaks boards and improve the kit (counts only in reports). |
| BC-8 | **Teacher notes:** what to do with a swollen or hot cell (stop, move it to a non-flammable surface outdoors, never charge it again), where to recycle cells and boards, and how to check boards at the start of term. |

## 3a. Meet your board

| ID | Requirement |
|---|---|
| MB-1 | **Lesson *Meet your board*** (`p2-mcu-02`), short, right after *Microcontroller basics* (which keeps input, process and output). micro:bit V2 first. **Front:** the 5×5 LED grid (also senses light), buttons A and B, the touch logo, the microphone light. **Back:** the processor, motion sensor (accelerometer and compass), speaker and microphone, USB socket, battery socket, reset and power button; the temperature sensor inside the processor. **Edge connector:** big pins P0, P1, P2, 3V and GND for crocodile clips; small pins need a breakout board. **Shared pins:** some small pins drive the LED grid, two are buttons A and B, two are used by add-on boards, so using them for something else stops the screen or buttons. **Power limits:** 3 V, small current per pin (links to *Board care*). **Radio and Bluetooth:** boards can talk to each other. **Extension boards** (MB-9). Checks that tick as the learner answers; history fact; CAPS codes. |
| MB-2 | **Tap-to-explore board map**, front and back, in the Electronics maps format (`content/electronics/maps/<id>/`): tap a part to highlight it, hear its name (Voice) and read what it does; reviewed and translated like other maps. |
| MB-3 | **"Find it" challenges** on the map: e.g. *Tap the pin you'd use for a buzzer*, *Which part knows the board is being shaken?*; pictures, few words, no typing. |
| MB-4 | **The on-screen micro:bit shows the part in use:** while a program runs in the editor or simulator, the part it uses (LED grid, a button, the speaker, a pin) is highlighted, with its name on tap. |
| MB-5 | **Shared-pin warnings in the lab:** in the breakout view, pins shared with the LED grid or buttons are greyed out while those are in use, with the reason on tap; using one anyway shows a warning, not a block. |
| MB-6 | **Printable pinout card:** one A5 page per board (pictures with numbered callouts, pin names as printed on the board), for classrooms and kit boxes; counted in paper use. |
| MB-7 | **Other boards:** the lesson, map and pinout card for the Pico and ESP32 are generated from the controller profiles (`content/controllers`), so a lesson's `controllers` picks the right version; shared-pin and voltage facts come from the profile. |
| MB-9 | **Extension boards** (last step of the lesson, plus a part on the board map): what a breakout or motor board is and why we use one: **more pins** (all edge pins brought out to headers), **more power** (its own battery input and a motor driver that switches battery power to the motor from the micro:bit's small signal, so a motor never connects straight to a pin), **easy plugs** (servo, motor, buzzer and sensor sockets). How the micro:bit talks to it: some pins pass straight through; others go over **I2C** (P19 and P20) to a helper chip that runs several motors and servos, which is why those pins are shared. Shown with the kit's own motor board (parts catalogue, brand-neutral picture, no maker's logo); a check: *Why does the motor plug into the motor board and not the micro:bit?* Links to *Board care* (never wire a motor to a pin). |
| MB-8 | **Junior picture version** at the start of the Junior *Code* tile, after Board care: *these are the buttons, these are the lights, shake it and it knows*; pictures and voice only. |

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
5. After *Microcontroller basics*, *Meet your board* is suggested next; tapping a part on the board map highlights it and says its name; a "Find it" challenge ticks when the right part is tapped.
6. In the lab breakout view, a pin shared with the LED grid is greyed out while the grid is in use, with the reason.
7. A lesson for the ESP32 shows the ESP32 board map and pinout card.
8. Each orientation video is under 5 MB, has captions and a transcript, and does not autoplay.

## 6. Work plan (queued in `docs/next.md`)

- BC-a: the topic, the lesson and badge, the enforced order, the poster (BC-1 to BC-4, BC-8).
- BC-b: lab and simulator warnings, the inventory care check (BC-6, BC-7).
- MB-a: the *Meet your board* lesson, board map, Find it challenges, pinout card, Junior version (MB-1 to MB-3, MB-6, MB-8, MB-9).
- MB-b: the part in use on the on-screen micro:bit, shared-pin warnings in the lab, other boards from controller profiles (MB-4, MB-5, MB-7).
- BC-c: kit additions in the parts catalogue and kit lists (BC-5).
- OV-a: the video player and rules (OV-1 to OV-6), ready for RaF Marketing's videos (OV-7).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-17 | First draft from the planning chat (owner, 2026-12-17) |
| 0.18 | 2026-12-20 | MB-b3b2: *Meet your board* for the Pico (`p2-mcu-03`) and the ESP32 (`p2-mcu-04`), picked by the lesson's `controllers`, each opening its board's map and pinout card (MB-7); AI-drafted, in review |
| 0.17 | 2026-12-20 | MB-b3b1: board maps for the Pico (`pico-board`, 10 parts) and the ESP32 (`esp-board`, 11 parts) in the Electronics library: wordless drawings with numbered parts, Find it and a history fact, AI-drawn and in review (drafts preview until reviewed); each map links to its board's pinout card, and the card back to the map (MB-7) |
| 0.16 | 2026-12-18 | OV-a2b built: a video's captions and transcript in another language are added from its back-office page (content editors and translators) as a draft, and reviewed on the language's own page by a reviewer who reads it, with its own checklist (meaning, safety words, children's words, local terms, captions in time, transcript matches; migration 0276). `video.json` keeps each language's status in `languages`; the live site offers a language once it is published, the drafts preview all of them |
| 0.15 | 2026-12-18 | OV-a2a built: *Content → Videos* in the back office lists each video with where it shows, its size and length; a video's page shows its captions and transcripts by language and the English transcript, links to it on the drafts preview, and has its own checklist (hands and screens only, the script matches the tour, captions, transcript, a light file) with no build test (migration 0275). Published videos can be withdrawn, and a withdrawn video leaves the live site. OV-a2 split into a2a and a2b (caption and transcript translations) |
| 0.14 | 2026-12-18 | OV-a1 built: the video format in `content/videos/<id>/` (`video.json` with place `lab`, `editor` or `board-care`, the video at most 6 MB and 30 to 120 seconds, English captions and transcript required, other languages from the files present), checked at build, with a test that each `bytes` is the file's real size. The player: closed until tapped (*Watch a 1-minute video (3 MB)*), a plain video from our own domain with no preload or autoplay, captions, *Read what the video says* and *Save the video for offline* (into the cache the service worker reads). On the lab, the code editor and *Board care*; nothing shows until a video is published. Back-office review and withdrawal wait for OV-a2 |
| 0.13 | 2026-12-18 | MB-b3a built: an A5 pinout card for each other board, made from its controller profile at `/electronics/boards/<id>/card/` (Pico, ESP32): the board's pin voltage and its most battery voltage, every pin as printed with what it can do, and the pins to leave alone (✕) or use with care (⚠) with why, the same words as the lab's pin picker; linked from the micro:bit's card under *Other boards*; counted in paper use as `pinout_card` (item `board-<id>`). Boards follow the editor's rule: published and not withdrawn, or all on the drafts site. The lesson and board map for each board wait for MB-b3b |
| 0.12 | 2026-12-18 | MB-b2 built: while a program runs on the on-screen micro:bit (code editor, lessons, simulator), an *In use* row under it names each part the program uses (LED grid, buttons A and B, touch logo, speaker, microphone, motion sensor, compass, temperature, light sensor, radio, pins 0 to 2), worked out from its MicroPython; tapping one says where it is on the board and what it does. The simulator itself is the micro:bit Foundation's, drawn in its own frame, so the row sits under it rather than on the drawing |
| 0.11 | 2026-12-18 | MB-b1 built: in the lab's breakout view with *Show all pins*, pins shared with something the chosen program keeps busy are greyed with a dashed edge and a ⚠ on their *Pin facts* button; tapping one says what shares it and *Busy now*. The display counts as busy unless the program calls `display.off()`, a button's pin when the program reads that button, and P19/P20 always (the board's own sensors). The lab wires only P0–P2, 3V and GND today, so a warning when wiring a shared pin comes when the lab wires more pins |
| 0.10 | 2026-12-18 | BC-b built: the lab's status bar and *What's happening* say *This would damage a real board* for a short, a battery's + on a ground, too much current through a pin, a motor on the micro:bit's power and a battery on the 3V pin, with *Find out why* linking to *Battery safety*, *Motor driver* or *Look after your board*. The robot simulator has no wires to get wrong (robot profiles, ADR-0008). The inventory's care check: bag, case and battery holder (there and fine, missing, damaged, or not part of this kit) on kits and boards, and *Why did it break?* (short, too much power, static, dropped, water, cable or socket, don't know) for broken items, in the item form and each stock take step (migration 0273, `inventory_care`). Offline, the count waits on the phone and the care check is asked again next time. Why boards break goes into reports as `care_broken`, counts only |
| 0.9 | 2026-12-18 | BC-c built: `anti-static-bag`, `board-case`, `battery-holder-insulated` and `board-storage-box` in the parts catalogue (AI price estimates, dated) and in *Board care*'s *What you need* with free stand-ins, so the class kit lists one bag, case and holder per group and one box per class; the Sakha kit is set up in the back office (*Shop → Kits*), where the owner adds them |
| 0.8 | 2026-12-18 | MB-a3 built: the A5 pinout card at `/electronics/maps/microbit-board/card/` (the board's front and back, the key to its 15 numbers in order, the big pins 0, 1, 2, 3V and GND as printed), linked from the board map and *Meet your board*, printed copies counted anonymously as `pinout_card` (migration 0272); the Junior picture version (buttons, lights, shake it) after Board care at the top of Junior *Code*, said aloud with the screen and kept offline |
| 0.7 | 2026-12-18 | MB-a2 built: the board map `microbit-board` (front and back, 15 numbered parts in all five families, in review) on the Electronics page, opened straight from `/electronics/#map-microbit-board` and linked from *Meet your board*; maps can carry optional *Find it* questions (1–8, each naming the part that answers it, translated with the map): tap the right part on the picture or the list, a wrong part says try again and opens no card |
| 0.6 | 2026-12-18 | MB-a1 built: the lesson *Meet your board* (`p2-mcu-02`, in review) after *Microcontroller basics*; MB-a split into a1 to a3 |
| 0.5 | 2026-12-18 | BC-a3 built: the classroom poster and checklist at `/electronics/look-after-your-board/poster/` (A4 or A3; the topic's picture with the key to its numbers below, and its seven rules taken from the topic in the page's language; the start- and end-of-lesson checklist with boxes to tick and lines for boards out and in), linked from the topic and the *Board care* lesson, printed copies counted anonymously as `care_poster` (migration 0271); the Junior picture version (hands on the table, hold the edges, back in the bag) at the top of the Junior *Code* tile, said aloud with the screen |
| 0.4 | 2026-12-18 | BC-a2 built: Phase 2+ lessons with a micro:bit or motor board, a starter program or a lab circuit show *Do Board care first* in place of the lesson's steps, checks, lab and editor link until Board care is done on this device or on the signed-in learner's profile (their own *I've finished*, a finished answer sheet, or the teacher's class mark, migration 0270); adults pass Board care's first three checks instead; the lesson stays whole without JavaScript and on paper, and the slides page is not gated. A device that has finished Board care opens these lessons for everyone using it |
| 0.3 | 2026-12-17 | BC-a1 built: the topic `look-after-your-board`, the lesson `p2-care-01` and the Board Keeper badge (in review); BC-a split into a1 to a3 |
| 0.2 | 2026-12-17 | *Meet your board* (MB-1 to MB-9): pins, buttons, board features and extension boards after *Microcontroller basics* (owner, 2026-12-17) |
