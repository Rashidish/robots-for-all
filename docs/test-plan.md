# Deferred test plan (people and devices)

> **Version:** 1.12 · **Date:** 2026-12-04 · **Owner:** Rashid Ishmail

**Decision (2026-11-22, owner):** because of time and people constraints, building continues with **automated functional tests only** (CI must pass before anything merges). The human and device checks below are collected here and run **once the full application is complete**, before the first public launch of lessons.

**Safety stays on:** until these checks pass, the live site keeps hiding unreviewed lessons (`SHOW_DRAFTS=false` in production). Turning lessons on is a one-line change per lesson once the checks below are done.

How to use this list: add a row whenever a step adds something only a person can check. Tick it off with who did it and when.

---

## A. Every lesson (repeat per lesson)

| # | Check | Who | Done |
|---|---|---|---|
| A1 | **Content review**: a teacher or coach reads the lesson in a preview link; wording suits the grade; steps are clear | Teacher / coach | |
| A2 | **Build test**: someone builds the robot using **only the printed lesson and template**; it works | Volunteer / club | |
| A3 | **Safety check**: tools, adult-help flag and safety notes are right; no coin cells, no mains | Adult reviewer | |
| A4 | **CAPS links confirmed** by a teacher (Coding and Robotics outcomes, and any Maths/NST links still marked "to confirm") | Teacher | |
| A5 | Template printed and the **50 mm check square measures 50 mm ± 1 mm** | Anyone | |
| A6 | Record names in the lesson (`reviewed_by`, `build_tested_by`) and set `status: published` | Claude, on request | |

**Lessons waiting for A1–A6:**

| Lesson | A1 | A2 | A3 | A4 | A5 | A6 |
|---|---|---|---|---|---|---|
| p1-lever-01 Snapping crocodile | | | | | | |
| p1-wheel-01 Rolling cardboard cart | | | | | | |
| p1-crank-01 Crank-powered waving rhino | | | | | | |
| p1-linkage-01 Extending grabber | | | | | | |
| p1-cam-01 Bouncing animal box | | | | | | |
| p1-lever-02 Robot arm with three lever types | | | | | | |
| p1-linkage-02 Waving robot (four-bar linkage) | | | | | | |
| p1-gear-01 Spinning gear train | | | | | | |
| p1-pulley-01 Rubber-band pulley lift | | | | | | |
| p1-motor-01 One-motor scribble robot (**also: an adult checks the 3 V circuit and battery holders**) | | | | | | |
| p1-idler-01 Idler gears: same way round (A5 on both board guides: the gears mesh without slipping with the small and the big idler) | | | | | | |
| p1-rack-01 Rack and pinion slider (also: one turn moves the rack about 108 mm; the axle hole in the base keeps the pinion meshed) | | | | | | |
| p1-ringgear-01 Ring gear: rolling inside (also: the inside teeth can be cut cleanly with scissors; the small gear rolls all the way round without jamming; two sheets) | | | | | | |
| j-robot-01 What is a robot? (Junior, Grade R: **A2 = a teach test** with a class, using only the printed lesson, arrow cards and mission sheet; A4 = the CAPS codes match docs/caps-foundation-codes.md; no template, so A5 n/a) | | | | | n/a | |
| j-tap-01 Tap it and it moves (as above, Grade R; also: the screen part stays short) | | | | | n/a | |
| j-helpers-01 Robots that help us (as above, Grade 1) | | | | | n/a | |
| j-build-01 Build a robot model (as above, Grade 1; also: the split-pin arm swings and the model carries a small toy) | | | | | n/a | |
| j-online-01 Safe on screens and online (as above, Grade 2; also: a teacher checks the online-safety wording is calm and age-appropriate) | | | | | n/a | |
| j-work-01 Robots at work (as above, Grade 2) | | | | | n/a | |
| p2-mcu-01 Microcontroller basics (as above; **build test is a run-through with a class**: the input → process → output sort and the brain map on paper; a learner with no device can follow it) | | | | | n/a | |
| p2-display-01 Blink a heart (A2 = run the starter on the on-screen and a real micro:bit; no template, so A5 n/a) | | | | | n/a | |
| p2-button-01 Button-controlled faces (as above) | | | | | n/a | |
| p2-light-01 Automatic night light (as above; also check the threshold works in a real classroom) | | | | | n/a | |
| p2-motor-01 Go and stop (**A3 includes the electrical design check: wiring diagram, L9110S, 2 × AA motor supply, shared GND**) | | | | | n/a | |
| p2-motor-02 Forward, stop, reverse (as above) | | | | | n/a | |
| p2-robot-01 Robot that reacts (as above; also: the micro:bit on its own 2 × AA pack, robot tested on the floor) | | | | | n/a | |
| p2-motor-03 Two motors: turning (as above; also: an adult checks the breakout board and two-motor wiring; the robot drives straight, spins and curves on the floor) | | | | | n/a | |
| p2-whisker-01 Whisker bumper (as above; also: an adult bends the paper clips; the bumper template printed at 100 %; the robot backs away from a real wall and the whiskers don't stay pressed) | | | | | | |
| p2-line-01 Follow the line (as above; also: an adult checks the sensor wiring; the robot follows a taped line with three curves on the floor; check the sensors see black insulation tape, and printed ink) | | | | | n/a | |
| p2-maze-01 Bump maze (as above; also: one printed stencil makes walls that stand by themselves when traced on cereal-box card; the tunnel roof halves join to 150 × 200 mm; the gate flap swings when the robot pushes it; the starter gets the real robot out of a six-wall maze) | | | | | n/a | |
| p2-art-01 Pen art (as above; also: an adult checks the servo wiring, with the servo pack + never joined to the micro:bit; the servo lifts the pen clear of the paper and lets it drop back; the real robot draws a square that closes to within 2 cm after tuning the turn pause; a cardboard SG90 stand holds the servo steady) | | | | | n/a | |
| p3-linemaze-01 Line maze (as above; also: the printed line maze tiles join and the taped lines match the screen; the real robot takes the left branch at a taped T junction and turns round at a dead end; two teams build, swap and race their own mazes) | | | | | n/a | |

---

## B. Devices and printing (once)

| # | Check | Done |
|---|---|---|
| B1 | Install and use on a **low-end Android phone** on mobile data | ✅ Owner, 2026-11-22 (Android + desktop) |
| B2 | Same phone in **airplane mode**: home, lessons, a downloaded lesson, its slides and template | |
| B3 | **TalkBack** (Android screen reader) on home, a lesson, slides and a template page | |
| B4 | **iPhone/Safari**: Share → Add to Home Screen, then offline use | |
| B5 | Print a template from **Chrome on Android** and from **Chrome/Edge on Windows**; 50 mm square correct | |
| B6 | Slides on a **projector** or large TV in a classroom; readable from the back | |
| B7 | Samsung Internet browser: install and offline | |
| B8 | **micro:bit**: on `/code/`, Send to micro:bit from Chrome/Edge on a computer; the heart blinks. Then Download .hex and copy it to the MICROBIT drive. Note the board version (V1/V2, printed on the back) | ✅ Owner, 2026-11-22 (Windows, Chrome): Send and Download both work |
| B10 | **Your own program**: blocks with button A, sent to the micro:bit | ✅ Owner, 2026-11-22 |
| B11 | **On-screen micro:bit vs real**: the same program behaves the same on both (LEDs, buttons, motor pins with the motor driver) | |
| B12 | **Sound on the on-screen micro:bit**: a program with music plays sound on a phone **and** a laptop (Windows Chrome) after tapping Run. If not: tap **Test sound** (a beep means the computer's sound works) and note the browser and whether "Sound is off" shows | |
| B14 | **Answer sheet**: print two lessons' answer sheets on a school printer; one A4 page each; learners in Grades 3–7 can read the questions and have enough room to write | |
| B15 | **Motor driver extension** on real parts: two motors on an L9110S (A on P0/P1, B on P2/P8, 2 × AA motor supply, adult wiring check); speeds 30%, 60%, 100% forward and backward match the on-screen micro:bit | |
| B16 | **Robot profile `l9110s-basic` on a real board** (micro:bit + L9110S): with `rfa_robot`, left and right motors go forward and backward at 30 %, 60 % and 100 %; stop stops both; whiskers on P12/P15 and line sensors on P13/P14 read right (check the line polarity on black insulation tape); the pen servo on P16 goes down and up. Then set `testedBy` and `status: published` in the profile | |
| B17 | **Robot sensors panel** on a phone with TalkBack: the four whisker and line checkboxes are announced and can be ticked; the left/right motor and pen lines are read out when they change | |
| B18 | **Robot tab on a budget Android phone**: the robot moves smoothly (about 30 frames a second) in the follow-the-line world with the micro:bit running; "Where is the robot?" and the challenge result are read out by TalkBack; the Monitor table is read row by row and the grid letters are readable | |
| B19 | **Surprise maze on two devices**: type the same maze number and size on two different phones; the mazes look the same. The mission checklist is read out by TalkBack, with "done" or "not done yet" for each mission | |
| B20 | **Print course on two different printers**: print bump maze 4817 (4 × 4) at 100 % from a phone or laptop; the calibration square measures **100 mm ± 1 mm** on both; the 15 tiles join with the corner marks lined up, following the assembly map; the build sheet's 25 walls match the walls on screen; lines and zones are readable on a black-and-white printer | |
| B21 | **Season 1 "Rhino Patrol" on the floor**: print and build the three courses (Junior 4 × 3, Grade 5–6 5 × 4, Senior 6 × 5) from Print course; each fits a classroom floor or a corridor; the tunnel, gate flap and waterhole walls stand up; a Grade 3–4 group finishes Junior with timed moves, and a Grade 7–9 group finishes Senior with sensors; teachers say the mission names and difficulty suit each grade band | |
| B22 | **Season banner with TalkBack and in sunlight**: choose a Season 1 course; the picker announces the "Season 1: Rhino Patrol" group; the banner reads the season name, its state and the description; the rhino badge is recognisable on a budget phone outdoors | |
| B23 | **Back office sign-in** (after `docs/deploy.md` §5): an email not on the Access list never reaches the sign-in page; a listed admin passes Access, signs in, sets up an authenticator app and lands on Home; a wrong code is refused; signing in as a different account from the Access email is refused; everything works on a phone at 360 px and with a keyboard only | |
| B24 | **Back-office roles**: an owner gives Reviewer to a signed-up account by email and takes it away; an owner can't give Owner; a super admin can; the last super admin can't be removed; the vaulted break-glass account signs in from the vault; every change shows in the audit log | |
| B25 | **Season dates from the back office**: a competition manager changes Season 1's start date on a phone and saves; a pull request opens that changes only `content/seasons/rhino-patrol.json` and names them; an end before the start is refused on the page; after the merge the Robot tab's season banner shows the new state; a reviewer without the competition manager or owner role doesn't see Seasons | |
| B26 | **Banner and switches from the back office**: an owner sets a banner for today to next week with a link and saves; after the merge it shows on a phone on the home page, a lesson and the code editor; TalkBack reads it as "Announcement"; closing it keeps it closed after a reload; switching Print course off hides the button after the merge; a competition manager does not see Site | |
| B27 | **Publish a lesson from the back office**: set reviewer names on Profile; an editor sends `p2-art-01` for review and merges once checks pass; a different reviewer opens the drafts preview (refused without Access), ticks all six items and approves; the editor-reviewer can't approve their own; a build tester records "built and works"; the lesson appears on the production site after the last merge; Unpublish takes it down; every step is in the history and the audit log; all on a phone at 360 px | |
| B28 | **Withdraw and restore**: a reviewer withdraws one template of a published lesson with a reason; after Merge now and the deploy, its page is gone from the live site and the lesson no longer lists it, while the drafts preview still has it; restoring brings it back; withdrawing a world removes it from the Robot tab and the lesson that opened it falls back to the micro:bit view; a competition manager can withdraw a season but not a lesson | |
| B29 | **Review a world in the back office**: an editor sends a new course for review; it shows on the drafts preview but not on the live site; a reviewer tries it on screen, ticks the five world items and approves; after Merge now it appears in the live Robot tab; Unpublish takes it off again; a lesson that opens an unpublished world falls back to the micro:bit | |
| B30 | **isiZulu with a first-language speaker** (before isiZulu is published): the reviewer reads the isiZulu interface and three Phase 1 lessons on a phone; technical words are understood or have an agreed loan word; a Grade 4 class understands the safety notes read aloud; a second speaker spot-checks one lesson | |
| B31 | **Add and remove a language**: an owner adds isiZulu on the Languages screen; the pull request has three files and passes CI; after merging, isiZulu shows as a draft with 0 % of the interface translated and nothing changes for learners; a reviewer ticks isiZulu on their Profile; removing needs its name typed; English can't be removed; a published language must be withdrawn first | |
| B32 | **Language switch on a phone** (drafts preview, then live once a language is published): English / isiZulu in the header; tapping isiZulu opens the same page at `/zu/…`; the site opens in isiZulu next time; TalkBack reads the page in the right language; links stay in isiZulu; offline, visited isiZulu pages still open | |
| B33 | **Review isiZulu in the back office**: a translator sends isiZulu for review; a reviewer without isiZulu on their Profile can't approve it; one with it reads the words side by side with English, ticks the five items and approves; approving is refused while words are missing; after Merge now the live site offers isiZulu | |
| B34 | **isiZulu interface words (AI draft)**: a first-language isiZulu speaker (the translator) reads every word on the drafts preview on a phone: meaning kept, safety words exact, words a Grade 3 child knows, local terms (e.g. robot, motor, micro:bit names), and fixes them before B33 | |
| B35 | **Review an isiZulu lesson in the back office**: Content → Languages → isiZulu → the crank rhino shows each part beside the English; a reviewer who reads isiZulu ticks the six items and approves; Merge now; on the live site (once isiZulu is published) the lesson shows in isiZulu, and after an English edit it shows in English until the translation is updated | |
| B36 | **Translation flags**: the back-office home and Content → Languages → isiZulu flag live lessons without a published isiZulu translation, a translation that needs updating after an English edit, missing interface words by area (worlds and challenges included), and the not-yet-translatable text | |
| B37 | **isiZulu template sheet printed**: print `rhino-parts.zu.svg` at 100 %; the 50 mm square measures 50 mm, parts match the English sheet exactly, every word on it is isiZulu and fits its space | |
| B38 | **Verify an organisation**: a coach verifier opens People → Organisations, sees a waiting school with its EMIS hint, calls the DBE-listed number, verifies by "official phone"; an unregistered club is verified by two phone-confirmed references; the audit log shows both | |
| B39 | **Parent enrols a child**: on a low-end phone, a parent opens a class's enrolment link (or scans its QR code), signs in with the emailed code, reads the notice and understands it (ask them to say back what is kept and who sees it), enrols their child; the isiZulu notice and consent words are reviewed by a first-language speaker; the child appears in the teacher's class | |
| B40 | **Parent manages a child**: on a phone, a parent opens Your account, sees their child's class and school, saves a copy of the records and opens the file, takes the child out of a class (the teacher no longer sees the child), then deletes the profile after the warning; the deleted child can no longer sign in | |
| B41 | **Certificate name, end to end**: with the live certificate service, a parent adds a child's name; in Supabase's table editor the `certificate_name` column shows only unreadable bytes; Supabase logs and the browser's storage hold no trace of the name; the parent replaces it, then removes it | |
| B42 | **Show names**: a teacher at a verified school taps Show names on a phone, sees the names for 2 minutes, leaves the app and returns (names gone); a teacher whose sign-in is older than 12 hours is asked to sign in again; a teacher of another class can't see them; Support sees each reveal in `name_reveals` without names | |
| B43 | **School enrolment by email**: with a real email provider, a teacher enrols three learners (one with a mistyped email); two parents receive the email in their inbox (not spam), the message has no child's name, the link opens on a phone; the mistyped one is reported and stays in the form; the teacher withdraws one waiting request | |
| B44 | **Parent confirms**: the parent opens the link, signs in with the same email, confirms with and without keeping the school's name; opening the link signed in with another email is refused; an expired link (after 14 days) says so | |
| B45 | **Due for deletion**: the data protection officer (with MFA) sees an aged test account on Privacy → Due for deletion with its school or display name and no child's name or contact; keeps one with a reason and deletes another; both show in the audit log as counts or reasons only; the home page flags the list after 7 days; a locked test account's sign-in is refused with the locked message | |
| B46 | **Daily job, live**: with an email provider, a test enrolment left unconfirmed gets reminders on days 5 and 10 with a working link and is gone after 14 days; an aged test account gets the 10- and 11-month warnings, appears on Due for deletion, and the Information Officer receives the 7-day notice; the Worker's cron runs show in Cloudflare without any names or emails | |
| B47 | **Learners sign in on a shared phone**: with the live sign-in service, three Grade 3–4 learners take turns on one low-end phone: class code, tap name, choose and repeat four pictures, then "Who's using this phone?" next time; a learner with a screen reader signs in with the picture names; five wrong tries lock for 5 minutes; a parent's "sign out everywhere" ends the session; a teacher resets a forgotten PIN; time how long a learner takes | |
| B48 | **Record a sheet offline**: a learner fills in a printed sheet, then on a phone in flight mode signs in (from "Who's using this phone?"), types the sheet code and records it; it shows "saved on this phone"; two learners do this on one phone; turning data on sends both, each under its own learner; the teacher sees them (step 6); a sheet printed before a lesson was changed still records | |
| B49 | **QR cards at an event**: an organiser prints a class's cards on A4 (four across, each scans from a cheap phone's camera), learners sign in by scanning; after the event "Withdraw all cards" stops them; a teacher resets a locked learner's pictures and the learner chooses new ones | |
| B50 | **Progress views**: a teacher opens a class of 30 on a phone, filters to Phase 1, reads the grid (scrolls sideways inside it, not the page), spot-checks a record against its signed paper sheet and revokes a wrong one; a parent sees their child's lessons and "Not yet" items in their language; a screen reader reads each cell's meaning | |
| B51 | **Badge review** (back office → Badges): a reviewer looks at each draft badge's picture (printed and on a phone, readable to Grade 3 learners, no words), its English and isiZulu name and description, and whether its rule is fair; then publishes it (status `published`, `reviewed_by`) | |
| B52 | **Earning a badge**: with live services, a learner records a complete sheet on a phone and sees "You earned a badge" with its picture; the parent gets the email (nickname and badge, no real name) and sees the badge in Your children; a class with "badges need a check" (switched on in the class's Progress) awards only after the teacher marks it checked; a revoked record doesn't award; a teacher revokes a badge given by mistake and it isn't given again | |
| B53 | **Check a certificate**: someone outside the school opens /verify/ on a phone, types a real code from a badge (any case, with or without dashes) and sees the badge, date and school; a withdrawn badge's code says withdrawn; no name or nickname appears anywhere | |
| B54 | **Certificates printed**: a parent downloads their child's certificate on a phone and prints it on a home or school printer (A4, colours, the name with any accents spelled right, the QR code scans to /verify/); a teacher downloads a class's badge cards (four per A4, cut on the dashed lines); a child without the name consent gets a blank line; the PDF is about 11 KB | |
| B55 | **Family group**: a homeschooling parent starts a family group on a phone, adds two children, a child signs in on the family phone with the code and pictures, the parent taps "Learn as" on their own phone, the other parent opens the link, is confirmed by name and sees the children; a ninth child is refused; a certificate says "Awarded by Robots For All" | |
| B62 | **Review and withdraw a Machines topic in the back office** (after migration `0030_machine_reviews.sql` is applied): an editor sends a topic for review; a reviewer opens it from Content → Machines, reads it on the drafts preview, ticks the seven items and approves; after Merge now it shows on the live Machine library and in its lessons' "Parts in this robot"; the same person can't approve a topic they sent; Withdraw takes it off the library and the lessons' strips, Restore brings it back; on a phone at 360 px | |
| B61 | **Machines topics review and build tests** (machines spec): a reviewer reads each topic page and its card on a phone (is it right, safe and clear for its grades?), checks the picture matches its numbered callouts, and builds each stand-in from the topic, doing its "Try it": straw bushing vs bare hole; rack and pinion and ring gear from the lesson templates (they mesh without slipping); marble bearing between two lids; straw thrust washer; Prestik collar; rubber-band spring with bottle caps; syringe damper (no needle); coin flywheel on a card disc; bottle-lid pulleys with a rubber band; lever on a pencil; four-bar card linkage; card cam; matchstick key and split-pin pivot | |
| B67 | **Junior for teachers**: a Foundation Phase teacher plans a term with the mission planner (grade, term, CAPS code); prints the observation checklist (one landscape A4) and the rubrics, and checks the rubric wording against CAPS Annexure B; tries pairs mode with two children on a projector, following only the teacher page's *Pairs mode: how to run it* steps | |
| B68 | **Junior observations recorded**: a Foundation Phase teacher with a Grade R class records Seen / Not yet (and a few levels) for one CAPS code on a low-end phone with data switched off, then switches data on and sees them sent; checks a parent sees only their own child's observations and another teacher sees none; checks the form reads well with a screen reader | |
| B69 | **Junior stories pictures** (with Grade R–2 children and a teacher): do children recognise each of the 6 scenes and 12 characters without words? Do the skin colours and hair styles let every child make a character like them? Do the card pictures (grow, shrink, hide, show, sound, speak) make sense when their names are spoken? | |
| B70 | **Junior Retell stories** (a teacher, then Grade R–2 children): a teacher reads story 6 (*Say no, tell a grown-up*: pictures, sounds and spoken words) and confirms it is calm and right for the age before it is published; children follow each strip without reading; do they understand "Not yet. Look at picture 3", and that some characters must wait? Are the eight stories' CAPS codes really practised? | |
| B71 | **Junior stories voices** (before go-live): a lawyer reviews the voices consent wording (`enrol_notice_voices`, `enrol_consent_voices`, `children_voices_consent`, `stories_voices_off`); on a real low-end phone, do the six cartoon voices (Boy and Girl especially) still hide a child's voice now that they were made clearer (owner, 2026-11-29), and can the words be understood? Is the microphone released straight after recording (the phone's indicator goes off)? Do a learner's lines go when they sign out of a shared phone? | |
| B72 | **Junior stories on a projector and with a screen reader**: a teacher runs Retell and Make your own on Big screen with a class; TalkBack on a low-end Android phone reads every scene, character, card, strip picture and voice picture by name, and the stage's summary makes sense | |
| B73 | **Two on-screen micro:bits and radio** (sim-radio SR-a): on a low-end Android phone, do two micro:bits running together stay usable? Does the 📶 mark make it clear a message arrived? With "Talk to my other tab" on, do two tabs on the same phone talk? Then download micro:bit 1's and micro:bit 2's programs to two real micro:bits: do they talk the same way as on screen? | |
| B74 | **Rhino collar radio lesson** (`p2-radio-01`, in review): a teacher runs it with a Grade 7 class on the on-screen micro:bits (one device per pair) and checks timing, wording and the CAPS links; someone builds it from the printed lesson with two real micro:bits and a battery pack; on a low-end Android phone, do both micro:bits stay usable for the whole lesson? | |
| B75 | **Electronics topics** (electronics spec E-2; `microcontroller`, `button`, `led`, `buzzer-speaker`, `battery-pack`, in review): a teacher reviews each topic and picture; **electrical safety** (battery only, 3–6 V, no coin or button cells, no mains); check the board prices against two South African shops; the Electronics tab and a topic card on a low-end phone at 360 px, online and offline. | |
| B76 | **Electronics maps** (electronics spec E-3; robot body, two-wheel car, rhino collar, in review): a teacher checks each picture matches its list and that every number points at the right part; Grade 4–6 learners find the micro:bit, a sense and a muscle on the car without help; on a low-end phone at 360 px, are the numbers big enough to tap? With a screen reader, does the numbered list make sense on its own? | |
| B77 | **Electronics in the back office** (electronics spec E-4): on staging, a content editor sends an Electronics topic and a map for review; a different reviewer ticks the checklist (electrical safety included) and approves; the change merges and the item goes live; a reviewer withdraws the map and restores it. Does the map page's placeholder warning make sense? | |
| B78 | **Electronics starting set** (electronics spec E-5; 21 more topics, in review): a teacher with electronics knowledge reviews each topic and picture; **electrical safety** on every one (battery only, 3–6 V, no coin or button cells, no mains; mains-powered things say an adult plugs them in); `battery-safety` reviewed with LiPo rules (Senior Phase, adult present, protection board, right charger); check that each Phase 2 and 3 lesson lists the right parts. | |
| B79 | **Microcontroller basics in class progress** (electronics spec E-6): on staging, a teacher marks two learners and then the whole class as "taught on paper", takes one mark back; a marked learner signs in on a shared phone and the "Do Microcontroller basics first" note is gone on a coding lesson; another learner records the p2-mcu-01 sheet and the note goes for them too. Is the list clear on a 360 px phone? | |
| B80 | **From history facts** (owner, 2026-11-29; 81 AI-drafted facts on every lesson, Machines and Electronics topic and map): a teacher checks each fact is true, has the right year, is brief and suits the grades; check the four isiZulu draft facts with a reader of isiZulu. | |
| B81 | **Parts prices** (robot-parts-next RP-1; 39 parts, AI-estimated rand ranges): the shop manager checks each range in two South African shops and corrects the catalogue; a teacher checks "You will need" and both totals on three lessons look right for a class. | |
| B82 | **Shop → Price list** (robot-parts-next RP-1 part 2; back office): as a shop manager, change one price, upload a three-line CSV price list (check the side-by-side changes), add a part and try to retire a part a lesson uses (refused, with the lessons named); each opens a pull request and shows in the audit log. A person without the role does not see Shop. | |
| B83 | **Class kit** (robot-parts-next RP-2): a teacher makes a kit for one lesson and for a term of four lessons for their real class, prints it on A4 and checks the counts are what they would buy (groups, reused tools and electronics, materials adding up) and that the adult-help note is there. Check the isiZulu page words with a reader of isiZulu. | |
| B84 | **Where to buy** (robot-parts-next RP-2b): the shop manager checks each of the eight AI-drafted shops is real, sells the parts linked to it and is suitable for schools, replaces home-page links with the part's own page where useful, and marks each shop checked (only checked shops show on the live site). Run **Check every link now** once a month. A teacher opens Where to buy on a lesson and a class kit on a cheap phone; sign in as a learner on the same phone and check Where to buy is gone. Check the isiZulu words with a reader of isiZulu. | |
| B85 | **More topics** (robot-parts-next RP-3): a reviewer reads each of the 13 new topics (8 Electronics, 5 Machines) in the back office: facts and history fact checked, the picture matches its numbered callouts, the stand-ins work (build the card ratchet, the ice-cream-stick scissor lift and the card Geneva wheel), the grades and CAPS codes fit Table 2-9, and the safety notes are right (relay: battery loads only; water pump: own batteries, everything dry). The shop manager checks the ten new parts' prices in two shops. | |
| B86 | **Robot recipes** (robot-parts-next RP-4): a reviewer reads the five recipes: each part's job is right, the picture's numbers match the list, the lessons really build the robot, the whole-robot kit list is what you would buy (two motors, two micro:bits for the collar), and each "Change one part" question works as a design task. On a cheap phone, open a recipe from the Machines and Electronics libraries, a topic's "Used in these robots" and a map's "How it's made" link. Check the isiZulu words with a reader of isiZulu. | |
| B87 | **One voice at a time on a low-end Android phone** (junior-stories S-10 a–f, step 6c; owner retest 2026-11-30): on the drafts preview, play story 1 and story 5 with the volume up. Check that ▶ is silent, that the helper never talks over a character at the start, during the story or at the end, and that tapping cards or characters while one is speaking only speaks the last tap's message afterwards. In Make your own, record a line, keep a voice and play it straight after a helper message. On the Junior grid page, run a mission with beeps. | |
| B88 | **Flags on the stage** (junior-stories S-11, step 6d; owner review 2026-12-02): on the drafts preview, on a phone, check each of the eight Retell stories: every "go there" picture in the strip has a flag on the stage with the same number, easy to see, not hidden by a character or the scene; the waterhole, flower and bus-stop pictures in the strip look like the place on the stage; flags turn green as they are reached; print a story from the browser and check the strip and flags are on the page; a screen reader reads "Flag 1: Bird goes here". Also check the two changed stories still make sense: Busy bee ends on the square above where it started, and the mouse starts at its hole and goes back next to it | |
| B89 | **Junior part cards** (robot-parts-next RP-5, §5): a reviewer checks the eight cards on the drafts preview (`/code/junior/parts/`): each picture looks like the part, each "find it at home" picture is something South African homes have, the sounds are pleasant and short, and the isiZulu names and sentences are right; then publish them (`status: published`, `reviewed_by`). Then try them with Grade R–2 learners: can they name each part and find one at home without reading? | |
| B90 | **Who we reach: the gender question and its wording** (impact reporting IR-1, §5.4; before go-live): a lawyer reviews the required gender question (Male or Female only, no opt-out) on every form (enrol through a class link, a school's list, a family child, the once-only prompt for existing accounts) against POPIA's minimum-data rule for children, and the wording: `who_gender_why`, `enrol_notice_counts`, `who_prompt_intro`, `who_place_why`, `privacy_counts_body`, together with the voices wording (B71). The privacy page was rewritten for accounts on 2026-12-03 (B94). On a cheap phone, a parent who signs in answers the one question for themselves and each child in one go; a teacher sees their class learners in the list too. A reader of isiZulu checks the `who_` words. | |
| B91 | **Counting prints and lessons taught** (impact reporting IR-2): on a cheap Android phone and a school laptop, print (or save as PDF) a handbook, slides, an answer sheet, a template, a template download and a Junior mission sheet, with the Print button and with the browser's own menu: each adds exactly one count (check in the database, with no account id). Print one with the phone offline and check it is counted when back online. Count a lesson taught signed out (with girls and boys) and signed in as a teacher; a parent signed in is told only teachers can. A reader of isiZulu checks the `taught_` words and `privacy_prints_body`. | |
| B92 | **Impact reports read by real readers** (impact reporting IR-4, §11): in the back office, make a funder report and a school report from the templates, save one as PDF from the printable view and download its CSV. Check that every group under 10 says "fewer than 10" on screen, in the PDF and in the CSV, and that the "How we count" page is clear. Then a funder and a school principal read a sample report: is it clear what each number means, and what isn't counted? | |
| B93 | **Before-and-after checks and teacher confidence** (impact reporting IR-5): a reviewer checks the AI-drafted check questions on `p2-mcu-01` and `p1-crank-01` (one right answer each, fair for Grades 3–6, matching the lesson) and a reader of isiZulu checks the `check_` and `confidence_` words and the crank lesson's isiZulu check. On a cheap phone, a learner signed in on the phone does the check before and after the lesson, records the answer sheet, and the record carries both scores; signed out, the phone says the score is not kept. A teacher sees the two confidence questions on the account page at the start of a term, answers or taps Not now, and isn't asked again until the term's end. | |
| B94 | **Lawyer review** (before go-live; `docs/legal/lawyer-review.md`): the lawyer works through the pack (privacy page, enrolment notice, gender question, voices, AI helper, names, operator role, counting, keeping and deleting, missing documents, planned features). Every recommendation becomes a change (or a feature stays off), recorded in the pack's §4. Includes B71 and B90. The owner names the Information Officer and sets `content/site/contact.json` before switching accounts on (the build refuses otherwise). A reader of isiZulu then checks the new `privacy_` words. | |
| B95 | **The public impact page** (impact reporting IR-6, §7): an owner publishes a real term's report to the impact page from the back office; a second person reviews the pull request (figures right, nothing narrows to a small group) and merges it. On a cheap Android phone, `/impact/` reads well at 360 px, opens offline, and the bars and numbers make sense to a funder and to a parent; a screen reader reads each bar's label and number. Check the isiZulu words with a speaker. |
| B96 | **The Junior picture check** (impact reporting IR-5b): a Foundation Phase teacher reviews the three missions chosen for `j-tap-01` (right level for Grade R, one clear answer each, no words needed). Then, with a real Grade R class, the teacher shows the pictures before and after the lesson and records the scores on a cheap Android phone, including once with no signal. Does pointing work for every child? Is it quick enough (under 5 minutes each time)? Do the scores reach the class's records? |
| B105 | **Simulator entries** (competitions CPT-2): once the competition service is deployed (`docs/deploy.md` §10), set up a simulator challenge with 3 tries for a test class. On a cheap phone a learner signs in, runs the course and taps Enter this run: does the score shown match the run on screen? Turn on airplane mode, run and enter again: is it kept, and sent when the phone is back online? Try a fourth entry (refused, no tries left). Set the phone's clock a day ahead and enter (refused). Make a maze day that opens tomorrow: can a learner see its maze number before it opens? Does the organiser see entrants, entries and offline entries? |
| B106 | **Leaderboards and official competitions** (competitions CPT-3): as a competition manager, set up an official simulator challenge in the back office and open it. Signed out on a cheap phone, open `/competitions/`, tap Leaderboard: are only nicknames, schools and provinces shown, and does "Provisional" show? As a parent, hide a child's nickname: does the board now say "Learner from <school>"? As a teacher, make a team of 3 from a class with a rude name: does it show as "Team from <school>" until a moderator renames it? Do the team's entries count against one set of tries? Open a board, go offline, open it again: is the saved board shown with its time? Is an "entrants only" board refused to a learner in another class? |
| B107 | **Real-robot event** (competitions CPT-4): print the event pack on a school printer at 100%: is the check bar 10 cm, and do the four tiles join with the line meeting at the edges? Read the safety rules to a class: are they clear? Set up a timed event, make teams (one learner each is fine), choose two judges and ask for a second judge per run (then try a run with only one judge: does its time stand?). Each judge opens the judge app once on a cheap phone, then turns on airplane mode: time three runs with the big button and one by typing, add a penalty, mark one Did not finish. Turn the connection back on: are all scores sent? Make the two judges differ by a lot on one run: does the organiser see it flagged, and does the head judge's decision clear it on the leaderboard? Try the showcase sheet and app criteria with a real robot: are they clear to a volunteer judge? |
| B109 | **Event day** (competitions CPT-4b): at a pilot venue, turn on event day for a timed event with two tables, 3 minutes per run and walk-ins allowed. Print the team cards: on a cheap Android phone, does the camera scan a card and check the team in (and on a phone that can't scan, is picking from the list quick)? Mark a team late and one absent; add a walk-in. Inspect robots with a real class's robots: are the six items clear to a volunteer, and does a robot with a coin cell get Fix with a reason? Try to score a run for a robot that hasn't passed (refused). Build the schedule and print it: are tables, breaks and times right? Move a run later. Open the big screen on a school projector and on a TV through a phone's screen mirroring: is it readable from the back of the hall, does the timer keep time, and do the views turn? Open `&table=1` on a phone beside the table. Turn the venue Wi-Fi off: does the big screen keep showing the last state, and does it catch up when the connection returns? Run the whole event on one phone's hotspot. |
| B110 | **Match play** (competitions CPT-4c): print the sumo ring tile four times on a school printer at 100%: do the quarters meet into a round ring, and is the white edge clear? Mark a soccer field with tape from the plan. Set up a match-play competition with 2 groups of 3 or 4 real class teams, 2 through, a third-place match; draw the groups and check every team plays every other once. Referee matches on a cheap Android phone with the Wi-Fi off, then back on: do the results arrive, and does the group table count points and tie-breakers as a teacher would on paper? Draw the knockout and check the seeding and any byes. Try a draw in a knockout match (refused) and a disqualification without a reason (refused). Open the leaderboard page and the big screen: is the bracket readable at 360 px and from the back of the hall? Print the bracket and the blank 8-team sheet. Are the match rules (pushing only, 15 cm square, one-minute rounds) right for Grades 4 to 9, and do they read well to a referee? |
| B115 | **Sponsors and prizes on the site** (competitions CPT-7 part 2): in the drafts preview (or with the Sponsors and Prizes switches on in a test copy), open a sponsored official competition's leaderboard on a cheap phone at 360 px: is the sponsor clear but not loud, and does nothing appear inside lessons or the editor? After results, as the winning team's teacher, confirm the hand-over: does it change for everyone, and can another school's teacher not confirm it? As an organiser of a class competition, add prizes for 1st to 3rd. As a competition manager, print the sponsor report to PDF: are small counts hidden, and is anything there a sponsor shouldn't see? Read the sponsor wording with the lawyer's advice (B94). |
| B116 | **Competition statistics** (competitions CPT-6): after a test event with at least ten learners, open Statistics under the competition as its organiser on a cheap phone at 360 px: do the numbers match what happened, and does any small group (two boys, one province) show only as "fewer than 10"? Open the leaderboard from a shared link in a private window: does the view count go up by one, and not again on reload? In the back office, run a report with Competition entrants split by gender and by province: are small cells hidden? Is anything on the statistics page something an organiser shouldn't see? |
| B117 | **Try at home** (parent engagement PE-a): (1) a reviewer reads the Try at home section and question of each lesson before publishing it (the new checklist tick): safe, about 10 minutes, household things only; (2) three parents with no technical background (one isiZulu-speaking) open `/home/p1-crank-01/` on a cheap Android phone from a link, do the activity with a child, and say whether the steps and question were clear; (3) *Read it to me* on that phone in English and isiZulu: is the voice understandable, or do we need recordings; (4) open it again in flight mode; (5) review the 40 national questions in `content/home/questions.json`. |
| B118 | **Parent messages** (parent engagement PE-b): in the drafts preview, as a parent with one child in a class, (1) enrol a child and, on the last step, choose WhatsApp and email with a local number and a day; check Your account shows the same choices; (2) with a test weekly question put in the inbox (owner, service role), tap *We did it*, then *Help*: the guide opens, *Tell the teacher* works once; (3) open Your account in flight mode: the messages still show; (4) a parent who reads little tries the buttons and the guide on a cheap Android phone; (5) the lawyer reviews the opt-in wording before `parent_channels` is switched on. |
| B114 | **Sponsors and prizes in the back office** (competitions CPT-7 part 1): as a competition manager, add a sponsor with a PNG logo and one with an SVG logo from a real sponsor's brand pack: do both show, and is an SVG exported from a design tool refused (scripts, outside links) when it shouldn't be? Try saving without ticking the rules. Name the sponsor on an official competition, then retire it: does it leave the competition, and are all three steps in the audit log? Add prizes for 1st to 3rd: are the value bands sensible for South African schools? With the Sponsors and Prizes switches still off, check nothing shows on the public site. |
| B113 | **micro:bit timing gate** (competitions CPT-4e) and the lesson **Build a race timer** (`p2-timer-01`, build test and review): with two real micro:bits (V1 and V2 if you have both), send the timing program from the judge app link (micro:bit 1 to the start gate, 2 to the finish gate), tape foil strips on a track and plug the finish gate into a cheap Android phone in Chrome and a laptop. Connect it in the judge app: does button B's test time arrive? Time ten runs of one robot with the gate and a stopwatch side by side: are gate times steady to about 1/100 s, does the foil close reliably for cardboard robots, and does a missed start or finish leave a clear way out (button A, stopwatch)? Check a run over 60 s and two events side by side with different radio groups. Then teach the lesson with a Grade 7 class: does the 20 ms question land, and does the on-screen pin touch work on a phone? |
| B112 | **Volunteer roles and training** (competitions CPT-4d part 2): with four adult volunteers who have never used the app, give each one role on the judges list. On a cheap phone, each opens the judge or event-day page and does their training: does it take about ten minutes, are the words clear to a volunteer who isn't a teacher, and do the questions test the rules that matter? Get one answer wrong on purpose: is the message kind? After passing, does the role's screen open, and does a screen for a role not given stay shut? Take one role away: does it lock? Check the isiZulu training words with a speaker. |
| B111 | **Judging and awards** (competitions CPT-4d): at a pilot showcase, make two panels in two rooms, put two judges on each and build 8-minute interview slots after the run schedule: does any team have an interview during one of its runs, and is the printed list clear to a door volunteer? Judges score interviews on cheap phones (one with the Wi-Fi off, then on): is the rubric quick, and do notes arrive? Write feedback a Grade 4 learner would understand; try a rude word (refused). As head judge, open the deliberation: are the far-apart flags useful, and does ranking for an award help choose the winner? Add the Teamwork and one own award; try confirming before choosing winners (refused), then choose and confirm. Print an award certificate: is the rosette and wording right? As the team's teacher, read the feedback after results: no judge's name, and kind? |
| B108 | **Results, certificates and appeals** (competitions CPT-5): after a test competition closes, as a teacher of an entrant's class, appeal for a team on a cheap phone: does the organiser see the reason, and can't confirm until they decide? Dismiss it with a sentence: does the teacher see it? Confirm the results: does the board stop saying Provisional? Print the class's certificates on a school printer: are the places right per grade group, does each team member's certificate list the team and nicknames, and is a learner without name consent printed with a blank line? Check a code on `/verify/`: competition and place, no name. As a parent, print your child's certificate. Reopen the results with a reason: does the code now say withdrawn? For an official event, do the same as a competition manager in the back office. Check the isiZulu certificate words with a speaker. |
| B104 | **Competitions set-up** (competitions CPT-1): on a phone at 360 px, as a lead teacher of a verified school, set up a simulator challenge for a class, open it and read its invitation code out to a coach at another club; the coach types it, accepts for their club and sees it in the list. Try a public leaderboard from an unverified school (refused), a name with a blocked word (held for a check), and, as a competition manager in the back office, hide it with a reason and show it again: does the organiser see the reason, and is each step in the audit log? Signed out, is only the public competition listed, with no learner details? Choose a colleague as organiser: can they now set one up for the school? |
| B103 | **SACE endorsement and report** (teacher PD TPD-5b): as PD manager, record a course as applied and then endorsed; print its activity profile and compare it with SACE's activity application form (anything missing?); put the endorsement on the certificates and check a new certificate prints the PD points. With two test teachers who gave SACE numbers and finished the course, download the SACE report: are the numbers right, only for endorsed days, and is the audit log entry there without numbers? Check the back office can reach the certificate service on the live site (if not, add a service binding). Give a test account the SACE reviewer role behind Cloudflare Access: can it see courses, profiles and reports but no comments, reflections, numbers or buttons? Then confirm the report's columns with SACE (with B98). |
| B102 | **Courses back office** (teacher PD TPD-5a): with a reviewer account, send a module and a course for review, tick the checklist and approve; the change merges and the site shows it published. With a PD manager account, open Course reports for a month with real pilot data: do the numbers match what the pilot teachers did, with groups under 10 hidden? Is the CSV readable in a spreadsheet? Check a flagged reflection: no name or email of the writer is shown; Fine and Remove the words both work and show in the audit log. |
| B101 | **Course 4 reviewed** (teacher PD TPD-4): a teacher who uses AI in class, and someone who knows the four sources in spec §4.3, read the seven modules and the bank. Is each source paraphrased fairly, with no long quotes? Is the AI wording honest (no "AI thinks")? Do module 4's data rules match POPIA and our helper's rules? Then a pilot group of teachers completes the course and teaches one AI activity. |
| B100 | **Courses 1–3 reviewed** (teacher PD TPD-3): for each course, a practising Coding and Robotics teacher of that phase reads every module and the final-check bank. Are the CAPS codes, levels, time shares and hardware right for the phase (check against the CAPS document, including the Intermediate Phase edition and the Senior Phase assessment table in use)? Is each check question fair, with one clear answer? Is the Professional Teaching Standards mapping right? Are the sources complete and the text our own? Then a pilot group of teachers completes each course before the SACE application (spec §9). |
| B99 | **Training record and follow-up** (teacher PD TPD-3, player): a teacher who passed a shared module in one course opens another. Is "Already completed in … on …" clear, and do Go to the next module and Repeat module do what teachers expect? Does the training record make sense, and does its downloaded file open in a spreadsheet on the phone? A month after the practice task, is the follow-up question clear? |
| B98 | **Course certificates and SACE numbers** (teacher PD TPD-2): a Foundation Phase teacher finishes the draft course signed in, teaches one Junior mission set and writes the reflection on a cheap Android phone. Is the 300-word box and its warning clear? Does the certificate download, print well in black and white, and check on `/verify/`? The owner confirms with SACE the format of a registration number and what SACE needs in the monthly report. |
| B97 | **Teacher courses on a phone** (teacher PD TPD-1): two practising Foundation Phase teachers each work through the draft course's two modules on a cheap Android phone, partly offline. Are the modules clear, and do Example, Try together and Your turn work as a sequence? Are the checks fair, with one clear answer each? Is the feedback form quick? Signed in, do the passes reach their account? A Foundation Phase subject adviser checks the CAPS statements in both modules. |
| B66 | **Junior patterns with children**: can Grade R–2 children copy a pattern, fill its gaps, find the odd card and make their own, from the spoken task alone? Do the pattern mission sheets print clearly in black and white? | |
| B65 | **Junior Grade 2 board features with children**: do Grade 2 children understand collecting (and in order), fire squares, jumping a log, starting outside and driving off the board, and the yellow-tile rule card, without reading? Do the third page of arrow cards (Jump, rule cards) print and cut cleanly? | |
| B64 | **Junior lessons in a classroom**: a Foundation Phase teacher reads the six lessons for wording (read aloud to Grade R), timing (about 30 minutes; 2–5 minutes per activity), the unplugged parts, and whether each lesson's CAPS codes are really covered | |
| B63 | **Junior mission kinds with children** (Grades R–2, a phone and a projector): do children understand each task when it is spoken (predict: tap where it stops; choose: tap the shortest way; complete: fill the empty box; fix; make it shorter), without reading? Can a Grade R child count the cards left on a Parsons mission? Is Big screen usable with 15 missions? | |
| B60 | **Junior printing**: print the arrow cards and the three mission sheets on a school printer (colour and black and white). Do the cards cut cleanly at 6.2 cm, and can a Grade R child tell the arrows apart in black and white? Do the boards fit one page? | |
| B59 | **Junior with children** (Grades R–2, cheap phones and a projector): can they add and take out blocks without help, read the pictures without words, and solve the three missions? If tapping doesn't work for them, ADR-0019's fallback (Blockly sideways) is built | |
| B58 | **AI helper safety, live** (owner, before switching the helper on and after any prompt or model change): `npm run helper-safety -- <model>` for each allowed model; every question passes; a reviewer reads the isiZulu answers | Part done: `claude-haiku-5-5` 59/59, owner, 2026-11-27 (prompts adult-v1, child-v1). Still to do: a reviewer reads the isiZulu answers |
| B57 | **Name key rotation rehearsal** (owner, before launch): on a test project with a few enrolled learners, make key 2, make it current, let the daily job run, check Privacy → Name key shows 0 on key 1, remove key 1 and print a certificate and tap Show names: the names are still right | |
| B56 | **Learning myself**: an adult beginner makes their own learner profile on a phone (the 18+ tick is required), taps Start learning, records a sheet offline, earns a badge, adds their own name and downloads a certificate saying "Awarded by Robots For All"; later joins an evening club's class and the coach sees them | |
| B13 | **Open in code editor** from a Phase 2 lesson on a phone, then Run and Send to micro:bit | |
| B9 | **micro:bit from Android**: Send to micro:bit over a USB-OTG cable in Chrome | |

---

## C. Before public launch (once)

| # | Check | Done |
|---|---|---|
| C1 | `robotsforall.org.za` connected (`docs/deploy.md` §4); HTTPS works; security headers present; `SITE_URL` variable set; `www.`, `robotsforall.co.za` and `robotsforall.africa` redirect to it with the path kept; the app installs and works offline from the new address | Part done: `robotsforall.org.za` works (owner, 2026-11-27). Redirects still to do |
| C2 | Vodacom ConnectU zero-rating applied for `robotsforall.org.za` (then MTN, Telkom, Cell C). Owner, 2026-11-27: Vodacom zero-rating is limited to specific institutions; approach Vodacom once the platform is complete and working | |
| C3 | Privacy page reviewed by the owner against POPIA | |
| C4 | Licence of `@inlang/plugin-message-format` confirmed (build-time tool) | |
| C5 | A short pilot: one class or club uses 2–3 lessons and gives feedback | |

---

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-22 | First list: lessons 1–3, devices, launch checks |
| 0.2 | 2026-11-22 | Lessons 4–6 added |
| 0.3 | 2026-11-22 | Lessons 7–10 added |
| 0.4 | 2026-11-22 | micro:bit flashing checks (B8, B9) |
| 0.5 | 2026-11-22 | B8 passed |
| 0.6 | 2026-11-22 | B10 passed; B11 added |
| 0.7 | 2026-11-22 | Six Phase 2 lessons added; B12 (laptop sound) and B13 (Open in code editor) |
| 0.8 | 2026-11-23 | B12 adds the Test sound check; B14 answer sheets |
| 0.9 | 2026-11-23 | B15 motor driver extension |
| 0.10 | 2026-11-23 | B16 robot profile `l9110s-basic` on a real board (ADR-0008) |
| 0.11 | 2026-11-23 | B17 Robot sensors panel with TalkBack |
| 0.12 | 2026-11-23 | C1, C2 name the hostname `robotsforall.org.za` and the redirects |
| 0.13 | 2026-11-23 | B18 Robot tab on a budget phone and with TalkBack |
| 0.14 | 2026-11-23 | B19 maze numbers on two devices; mission checklist with TalkBack |
| 0.15 | 2026-11-23 | B20 print course on two printers |
| 0.16 | 2026-11-24 | Lesson p2-motor-03 Two motors: turning |
| 0.17 | 2026-11-24 | Lesson p2-whisker-01 Whisker bumper |
| 0.18 | 2026-11-24 | Lesson p2-line-01 Follow the line |
| 0.19 | 2026-11-24 | Lesson p2-maze-01 Bump maze |
| 0.20 | 2026-11-24 | Lesson p2-art-01 Pen art |
| 0.21 | 2026-11-24 | Lesson p3-linemaze-01 Line maze |
| 0.22 | 2026-11-24 | B21 Season 1 courses on the floor |
| 0.23 | 2026-11-24 | B22 season banner |
| 0.24 | 2026-11-24 | B23–B24 back office |
| 0.25 | 2026-11-24 | B25 season dates from the back office |
| 0.26 | 2026-11-24 | B26 banner and switches |
| 0.27 | 2026-11-24 | B27 publish a lesson from the back office |
| 0.28 | 2026-11-24 | B28 withdraw and restore |
| 0.29 | 2026-11-24 | B29 review a world |
| 0.30 | 2026-11-24 | B30 isiZulu with a first-language speaker |
| 0.31 | 2026-11-24 | B31 add and remove a language |
| 0.32 | 2026-11-24 | B32 language switch |
| 0.33 | 2026-11-24 | B33 review isiZulu |
| 0.34 | 2026-11-24 | B34 isiZulu interface words (AI draft) |
| 0.35 | 2026-11-24 | B35 review an isiZulu lesson in the back office |
| 0.36 | 2026-11-24 | B36 translation flags |
| 0.37 | 2026-11-24 | B37 isiZulu template sheet printed |
| 0.38 | 2026-11-25 | B38 verify an organisation |
| 0.39 | 2026-11-25 | B39 parent enrols a child |
| 0.40 | 2026-11-25 | B40 parent manages a child |
| 0.41 | 2026-11-25 | B41 certificate name end to end, B42 Show names |
| 0.42 | 2026-11-25 | B43 school enrolment by email, B44 parent confirms |
| 0.43 | 2026-11-25 | B45 Due for deletion |
| 0.44 | 2026-11-25 | B46 daily job, live |
| 0.45 | 2026-11-25 | B47 learners sign in on a shared phone |
| 0.46 | 2026-11-25 | B48 record a sheet offline |
| 0.47 | 2026-11-25 | B49 QR cards at an event |
| 0.48 | 2026-11-25 | B50 progress views |
| 0.49 | 2026-11-25 | B51 badge review |
| 0.50 | 2026-11-25 | B52 earning a badge |
| 0.51 | 2026-11-25 | B53 check a certificate |
| 0.52 | 2026-11-25 | B54 certificates printed |
| 0.53 | 2026-11-25 | B55 family group |
| 0.54 | 2026-11-25 | B56 learning myself |
| 0.55 | 2026-11-25 | B57 name key rotation rehearsal |
| 0.56 | 2026-11-27 | B58 AI helper safety, live |
| 0.57 | 2026-11-27 | B58: Haiku 5.5 safety test set 59/59 (owner) |
| 0.58 | 2026-11-27 | C1: robotsforall.org.za live, redirects outstanding; C2: approach Vodacom once the platform is complete |
| 0.59 | 2026-11-27 | B59 Junior with children |
| 0.60 | 2026-11-28 | B60 Junior printing |
| 0.61 | 2026-11-28 | B61 Machines topics review |
| 0.62 | 2026-11-28 | B62 review and withdraw a Machines topic in the back office |
| 0.63 | 2026-11-28 | B61 build tests for every Machines topic; three gear topic lessons waiting for A1–A6 |
| 0.64 | 2026-11-28 | B63 Junior mission kinds with children |
| 0.65 | 2026-11-28 | Six Junior lessons waiting for A1–A6; B64 Junior lessons in a classroom |
| 0.66 | 2026-11-29 | B65 Junior Grade 2 board features with children |
| 0.67 | 2026-11-29 | B66 Junior patterns with children |
| 0.68 | 2026-11-29 | B67 Junior for teachers |
| 0.69 | 2026-11-29 | B68 Junior observations recorded |
| 0.70 | 2026-11-29 | B69 Junior stories pictures |
| 0.71 | 2026-11-29 | B70 Junior Retell stories |
| 0.72 | 2026-11-29 | B71 Junior stories voices (lawyer, real phone) |
| 0.73 | 2026-11-29 | B72 Junior stories on a projector and with a screen reader |
| 0.74 | 2026-11-29 | B73 Two on-screen micro:bits and radio |
| 0.75 | 2026-11-29 | B74 Rhino collar radio lesson |
| 0.80 | 2026-11-29 | B78 Electronics starting set |
| 0.81 | 2026-11-29 | B79 Microcontroller basics in class progress |
| 0.82 | 2026-11-30 | B80 From history facts |
| 0.83 | 2026-11-30 | B81 Parts prices |
| 0.84 | 2026-12-02 | B90 Who we reach: the gender question and its wording (lawyer), privacy page |
| 0.85 | 2026-12-02 | B91 Counting prints and lessons taught |
| 0.86 | 2026-12-02 | B92 Impact reports read by real readers |
| 0.87 | 2026-12-03 | B94 Lawyer review (the pack in `docs/legal/lawyer-review.md`); B90 privacy page rewritten |
| 0.88 | 2026-12-03 | B93 Before-and-after checks and teacher confidence |
| 0.89 | 2026-12-03 | B95 The public impact page |
| 0.90 | 2026-12-03 | B96 The Junior picture check |
| 1.03 | 2026-12-04 | B109 Event day |
| 1.04 | 2026-12-04 | B110 Match play |
| 1.12 | 2026-12-04 | B118 Parent messages |
| 1.11 | 2026-12-04 | B117 Try at home |
| 1.10 | 2026-12-04 | B116 Competition statistics |
| 1.09 | 2026-12-04 | B115 Sponsors and prizes on the site |
| 1.08 | 2026-12-04 | B114 Sponsors and prizes in the back office |
| 1.07 | 2026-12-04 | B113 micro:bit timing gate and Build a race timer |
| 1.06 | 2026-12-04 | B112 Volunteer roles and training |
| 1.05 | 2026-12-04 | B111 Judging and awards |
| 1.02 | 2026-12-04 | B108 Results, certificates and appeals |
| 1.01 | 2026-12-04 | B107 Real-robot event |
| 1.00 | 2026-12-04 | B106 Leaderboards and official competitions |
| 0.99 | 2026-12-03 | B105 Simulator entries |
| 0.98 | 2026-12-03 | B104 Competitions set-up |
| 0.97 | 2026-12-03 | B103 SACE endorsement and report |
| 0.96 | 2026-12-03 | B102 Courses back office |
| 0.95 | 2026-12-03 | B101 Course 4 reviewed |
| 0.94 | 2026-12-03 | B100 Courses 1–3 reviewed |
| 0.93 | 2026-12-03 | B99 Training record and follow-up |
| 0.92 | 2026-12-03 | B98 Course certificates and SACE numbers |
| 0.91 | 2026-12-03 | B97 Teacher courses on a phone |
| 0.79 | 2026-11-29 | B77 Electronics in the back office |
| 0.78 | 2026-11-29 | B76 Electronics maps |
| 0.77 | 2026-11-29 | B75 Electronics topics (first five) |
| 0.76 | 2026-11-29 | p2-mcu-01 Microcontroller basics (lesson check, run-through with a class) |
