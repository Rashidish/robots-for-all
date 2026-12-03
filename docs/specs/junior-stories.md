# Spec: Junior stories: characters, scenes and voices

> **Version:** 0.18 · **Date:** 2026-12-03 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-28: "Go with all")
> Depends on: Junior (`docs/specs/junior.md`: picture cards, tap-to-add row, sign-in with QR card, big screen, CAPS tags), M5 classes, families and records (`docs/specs/M5-teach.md`, `docs/specs/M5-family-and-personal.md`). Brainstorm: build-plan board, "Junior stories: character voices".

## 1. Purpose

Junior's grid mode teaches puzzle thinking: one robot, one goal, a best route. **Stories** add creative coding for Grades R–2, in the style of ScratchJr. A child puts characters into a scene and gives each one a row of the same picture cards: move, turn, jump, say something, make a sound, wait. Then they tap ▶ and the characters act out a story.

**Owner decisions (2026-11-28)**
1. Stories are built **now**, not after the Junior launch (this replaces the reminder in CLAUDE.md §4).
2. Both ways of playing:
   - **Retell**: act out a given story, following a picture strip.
   - **Make your own**: a free scene with no right answer.
3. All **eight stories** (§4) are available. **Teachers and parents set stories** for their class or child; free-form stays open to everyone.
4. Scenes include a **city** and an **ordinary neighbourhood**, not only rural settings: not every learner lives in the countryside.
5. Children's voices go through a **voice filter on the device before anything is saved**:
   - six cartoon voices;
   - no natural voice for children;
   - the microphone is on only during the 5-second recording;
   - adults choose natural voice on or off for their own narration (§5).

**Why it matters:** the CAPS Foundation Phase asks Grade R–2 learners to put picture stories in order (C.1) and to keep personal information safe (D-codes). Retell stories do both, and Make-your-own gives children something of their own to show the class.

## 2. Scope

**In scope**
- A **Stories** section inside Junior: scenes, characters, picture cards for each character, ▶ to play.
- **Retell** stories with a 3–4 picture strip, checked against what the child built; stars as in grid mode.
- **Make your own**: free scenes, saved on the device.
- **Story sets:** a teacher sets stories for a class, a parent for their child.
- **Voices:** record up to 5 seconds on the 🎤 card, choose one of six cartoon voices, keep the filtered sound only.
- Eight stories (§4) and six scenes (§3).
- Big screen (projector) and offline, as the rest of Junior.

**Out of scope (later)**
- Sharing stories beyond the device (to the class gallery or the teacher's phone). This needs moderation and a separate consent decision.
- Drawing or photo backgrounds, and children drawing their own characters.
- Text in speech bubbles: Grade R–2 children don't read yet, so speech is voice or a picture bubble.
- AI of any kind on stories or voices.

## 3. Scenes and characters

**Scenes** (pictures without words, drawn simply so they're small to download):

| Scene | For stories |
|---|---|
| Bush with a waterhole | 1 Rhino, 8 Tortoise and Hare |
| Garden with flowers | 2 Busy bee, 7 Mouse counts seeds |
| **City street**: tall buildings, a pedestrian crossing, a bus stop | 3 My morning, 6 Say no |
| **Neighbourhood street**: houses, a spaza shop, a bus stop, a soccer field | 3 My morning, 4 The lost ball |
| Classroom | 5 Robot tidies up, 6 Say no |
| Rural village: huts, a path, cattle | Make your own (and other versions of 3 and 4) |

"My morning" (story 3) can be set in **city, neighbourhood or village**: the teacher or parent picks, or the child does.

**Characters:**
- Rhino, Bird, Bee, Girl, Boy, Dog, Mouse, Robot, Stranger (a plain grown-up figure, no costume), Teacher, Tortoise, Hare.
- Props: flowers, ball, bin, litter, seeds, a waterhole.
- The Girl and Boy have no names, so children don't add their own details.
- They show a range of skin tones and hair, chosen by the child.

## 4. The eight stories

| # | Story | Characters (default voice) | What the child codes | Links |
|---|---|---|---|---|
| 1 | Rhino finds the water | Rhino (Giant), Bird (Mouse) | Rhino walks to the waterhole; Bird flies over and says "this way!" | Rhino lessons; caring for animals; C.1, C.3 |
| 2 | Busy bee | Bee (Bee), three flowers | Bee visits each flower in turn, then flies home | Plants need bees; counting 1–3; C.1, C.2 |
| 3 | My morning | Girl or Boy (Girl / Boy) | Wake up, wash, eat, walk to the bus stop, wave goodbye | Daily routines; first, next, last; C.1 |
| 4 | The lost ball | Boy, Dog (Mouse), Girl | Ball rolls away; Dog finds it; the children say "thank you" | Asking for help, sharing; C.1, C.3 |
| 5 | Robot tidies the classroom | Robot (Robot), Girl | Robot picks up litter and takes it to the bin; Girl cheers | What robots do for people; R.1, R.2 |
| 6 | Say no, tell a grown-up | Boy, Stranger (Robot), Teacher | Stranger asks for the boy's name and where he lives; Boy says "No!" and walks to the Teacher | Keeping personal information safe; D-codes |
| 7 | Mouse counts seeds | Mouse (Mouse) | Mouse collects 5 seeds one by one, counting, then takes them home | Counting; repeat (×5); C.1, C.6 |
| 8 | Tortoise and Hare | Tortoise (Giant), Hare (Mouse) | Hare zooms ahead and naps; Tortoise keeps going and wins | Public-domain fable retold in our own words; keep trying; C.1 |

- Each story is data, like missions: `content/junior/stories/<id>.json`, with its scene, characters, picture strip, CAPS codes, grades and term.
- **The wording of story 6** (strangers) is reviewed by a teacher before publishing.
- Folktales are used only if public domain, retold in our own words.

## 5. Voices and privacy (POPIA)

**How recording works**
1. The child taps the 🎤 card on a character.
2. The microphone switches on for up to 5 seconds, then off.
3. The child picks a voice picture and hears the line in that voice.
4. ✓ keeps the **filtered** sound. The natural recording is never written to storage: it exists only in memory while the child chooses, then is discarded.

**Six voices** (Web Audio built into the browser, no extra download; each has a picture):

| Voice | Sounds like |
|---|---|
| 🦏 Giant | slow and deep |
| 🐭 Mouse | fast and squeaky |
| 🤖 Robot | metallic |
| 🐝 Bee | buzzy, wobbly |
| 👦 Boy | a **cartoon** boy's voice |
| 👧 Girl | a **cartoon** girl's voice |

- Boy and Girl are pitch-shifted and smoothed so they hide a child's voice as well as Robot does. They never sound like the child.
- A voice can be used by only one character in a story, so it's clear who is speaking.
- To change a voice, the child records again: the original is gone.

**Rules**
- **Children always get a filter.** There's no natural-voice option for anyone under 18.
- ~~**Adults** (teachers and parents, signed in) can turn natural voice on or off for their own narration. They consent for themselves.~~ **Owner decision (2026-11-29): no natural-voice switch.** Adults signed in on the phone can record too, but their lines are always turned into a cartoon voice, like children's.
- Sounds are stored **on the device only**. They are never uploaded, never sent to AI and never used to identify anyone. They're deleted with the story, and when a learner signs out of a shared device.
- **Consent:** part of the parent consent at account setup (M5), not a separate switch elsewhere. Wording below, **approved by the owner on 2026-11-28 for building**. A lawyer reviews it later (test plan), and it can change then.

**Consent wording** (English source; translation keys follow the `enrol_*` and `children_*` patterns):

| Key | Where | Text |
|---|---|---|
| `enrol_notice_voices` | Enrolment notice, "What we keep about your child, and why", after `enrol_notice_not_kept` | In Junior stories, your child can record a short line, up to 5 seconds, for a cartoon character. The phone or tablet turns it into a cartoon voice straight away, and only the cartoon voice is saved, on that device only. We never receive it, never send it to any AI and never use it to recognise your child. It is deleted with the story, or when your child signs out of a shared device. |
| `enrol_consent_voices` | Enrolment consent, a tick box after `enrol_consent_class` (**optional**, not ticked by default) | Let my child record cartoon-voice lines for Junior stories, kept on the device only. |
| `children_voices_consent` | The child's page in the parent's account (change later) | Let my child record cartoon-voice lines for Junior stories, kept on the device only. |
| `stories_voices_off` | Shown to the child on the 🎤 card when it isn't allowed (with a picture) | Ask your grown-up to switch this on. You can use the ready-made sounds. |
| ~~`stories_adult_voice`~~ | *(not built: no adult switch, owner 2026-11-29)* | |

**Rules for the wording**
- Without the tick, the 🎤 card shows `stories_voices_off`, and the child uses ready-made sounds. Everything else in Stories works.
- Withdrawing the tick in the account deletes any recorded lines on devices the child signs in to.
- `enrol_notice_withdraw` already covers changing consent at any time.
- Children who aren't signed in (free play) can't record. They use the ready-made sounds only, because a parent's consent is needed first.

## 6. Users and journeys

- **Teacher sets stories:** on the class page, the teacher ticks stories (for example 3 "My morning" with the neighbourhood scene, and 6 "Say no"). The learners see them first, marked with a star, under "Set for you".
- **Parent sets stories:** same, from the family view, for their own child.
- **Learner retells:** opens "My morning", sees four pictures (wake up, wash, eat, bus stop), gives the Girl cards for each step, taps ▶, and the story plays. If it matches the strip, they get stars.
- **Learner makes their own:** picks the city scene, adds Robot and Dog, records the Dog saying "woof" in the Mouse voice, plays it to the class on the big screen.
- **Offline:** everything works after the first visit, including recording, which needs no internet.

## 7. Requirements

| ID | Requirement |
|---|---|
| S-1 | A **Stories** section in Junior: a scene, up to 4 characters, a card row per character, ▶ plays every character's row at the same time. |
| S-2 | Cards: move (4 directions, or forward and turn as in the grade's mode), jump, grow/shrink, hide/show, wait, play sound, **speak** (🎤 recorded line or a ready-made sound), repeat number under the card, ▶ start. No text. |
| S-3 | **Retell:** a 3–4 picture strip. The story checks the order of what happens against the strip (who moves where, who speaks), with stars as in grid mode. |
| S-4 | **Make your own:** any scene and characters; saved on the device (named by a picture, not text); up to 10 stories per learner on a device. |
| S-5 | **Sets:** a teacher sets stories (and a scene for story 3) for a class; a parent for their child. They show first under "Set for you". Stored with the class or family records (M5), not with the child. |
| S-6 | **Voices:** as §5. The 5-second limit is enforced, the microphone is released as soon as recording stops, and only the filtered sound is stored. |
| S-7 | **Data:** stories, scenes and characters are content files checked at build (CAPS codes, grades, term, strip). Recorded sounds stay in the browser's storage on that device only. |
| S-8 | **Big screen**, offline, 360 px phone, WCAG 2.2 AA (every card and character has a spoken name), interface words through i18n. |
| S-10 | **One voice at a time** (owner, 2026-11-30). The helper voice that gives directions and advice ("Not yet. Look at picture 3…", "Well done", voice and saving messages) never talks over a character. While ▶ is playing, or a character's recorded line, ready-made sound or voice preview is still sounding, helper messages wait in a short queue and play only after the last character sound has finished, followed by a short pause (about half a second). Only the newest message of each kind is kept, so the child doesn't hear a backlog. Tapping ▶ again, Stop, or leaving the story clears the queue. A helper message never cuts off a character; a character starting to speak stops a helper message that is still talking. The same rule applies on the Junior grid page. **Owner retest (2026-11-30, after #209): still overlaps at ▶, at the end and when tapping cards or characters on a phone.** So: (a) ▶ never speaks ("Playing" is shown and announced to screen readers only); (b) a character's turn is reserved **before** anything loads (a recorded line read from the phone counts as sounding from the moment the card plays, not when the sound starts); (c) the story counts as playing until the **last character line or sound has really ended**, not when the last step is drawn; (d) the helper counts as talking until the phone's speech engine reports silence (`speechSynthesis.speaking` checked every 100 ms, at most 10 s), not a time guessed from the message length; (e) after cancelling the helper, a character waits until the speech engine is silent (at most 300 ms) before its sound starts; (f) a message for a tap made while a character is sounding is shown, and spoken only if it is still the newest when all is quiet. |
| S-11 | **Show where to go** (owner, 2026-12-02: the strip shows a flag, but the stage doesn't show where the flag is). In Retell, every strip picture that means *go somewhere* puts a **numbered flag on the stage** at that spot, with the same number as its strip picture: a square (`reach`) gets the flag on that square; a place (`place`, e.g. the waterhole) gets the flag on the place, and its strip picture shows the place's own picture next to the character instead of a plain flag. A flag is drawn behind characters and props, never covers a start square, and turns green when the right character arrives in the right order. Flags show before ▶ and stay during play. The printed mission sheet shows the same numbered flags. Make your own has no flags. Screen readers hear "Flag 1: bird goes here" style labels (i18n). Build check: every `reach` and `place` target is on the stage, not on a start square, and reached by the story's solution in every scene. |
| S-9 | **Size:** scenes and characters are simple SVG. The Stories section adds under 60 KB compressed, excluding sounds. |

## 8. Threat notes

| Threat | Mitigation |
|---|---|
| A child's natural voice stored or leaked | Filtered before storage; no natural voice for children; never uploaded; no AI; deleted on sign-out of a shared device |
| The microphone left on | On only for the 5-second recording, released straight after; the browser's microphone indicator shows |
| A child says personal details in a recording | It stays on the device, and the filter disguises the voice; story 6 teaches not to; no sharing in this version |
| A stranger story upsets a child | Teacher review of the wording; calm, everyday pictures; ends with the child safe with the Teacher |
| Recording without consent | The 🎤 card works only when the parent ticked `enrol_consent_voices` (or `children_voices_consent`); free play without sign-in can't record |
| Sets reveal something about a child | Sets are stored on the class or family, not the child; they list story ids only |

## 9. Acceptance criteria

- [ ] All 8 stories play in Retell; a correct retelling gets stars, a wrong order says "try again" (e2e, 360 px).
- [ ] Make your own: add characters, cards, play, save, reopen offline (e2e).
- [ ] A teacher's set shows first for the class's learners; a parent's for their child (e2e).
- [ ] Recording: microphone on for at most 5 s; only the filtered sound in storage; no natural-voice option for a learner; an adult can switch natural voice on (unit tests with a fake microphone, e2e).
- [ ] Sounds are deleted when the learner signs out of a shared device (e2e).
- [ ] Size budget (CI); accessibility check on the Stories pages.
- [ ] People checks in the test plan: story pictures and wording reviewed (story 6 by a teacher); voices on a real low-end phone (do Boy and Girl hide the child's voice?); the consent wording (lawyer).

## 10. Work plan

Spec approved by the owner (2026-11-28). Then:

1. *(built 2026-11-29)* **Scenes and characters:** the content format for stories, the 6 scenes and 12 characters as SVG, and the card row per character with ▶ (S-1, S-2, S-7).
   - Built on `/code/junior/stories/`, linked from Junior. Scenes (320 × 200, an 8 × 5 stage of squares) and characters (40 × 40) are SVG paths in `content/junior/stories/scenes/` and `characters/`, with no words; the build checks ids, voices, plain paths and colours (`skin` and `hair` only on people). People have 4 skin colours and 3 hair styles, chosen by the child.
   - Cards: the four direction arrows, jump and wait (Junior's pictures), grow, shrink, hide, show, sound, speak, and ×2–×5 under the last card. Each character starts on its own square; ▶ plays every row together, one card per step, and the edge of the stage stops a character. Until step 4, Speak plays the character's ready-made sound with a speech bubble.
2. *(built 2026-11-29)* **Retell and the eight stories:** picture strips, checking, stars (S-3).
   - The Stories page opens on **Retell a story** (eight stories, numbered, with stars earned) or **Make your own**. A story fixes its scene (story 3: neighbourhood, city or village; story 6: city or classroom) and its characters; the child gives each character cards.
   - The strip's 3–4 pictures show who and what: going to a place, a prop or another character, or a card (speak, jump, shrink). After ▶, pictures that happened in order turn green; the first one that didn't is outlined, and the child hears "Not yet. Look at picture 3 and try again." A picture may happen at the same moment as the one before, so a character who must wait uses Wait cards.
   - Two stars for the fewest cards (each story's `best`, checked at build by playing its solution in every scene), one star otherwise; kept on the phone.
3. *(built 2026-11-29)* **Make your own:** saving on the device (S-4).
   - **Save** keeps the scene and characters (with their looks, start squares and cards) in this phone's storage, on a shelf for the learner signed in on this tab, or the free-play shelf when no one is. Up to 10 per shelf; the 11th asks the child to take one away first.
   - **My stories** shows each saved story as its picture (the scene with its characters) and a number, never text. Tapping one opens it to play or change; Save then saves over it. **Start a new story** clears the stage. Each has a button to take it away, after a confirmation.
   - Nothing is sent anywhere; a saved story is checked when it is read back, and a broken one is left out.
4. *(built 2026-11-29)* **Voices:** recording, the six filters, storage and deletion rules, ~~the adult switch,~~ and the consent wording in §5 (S-6).
   - **Consent** (owner, 2026-11-29: consent is given at enrolment, and can be changed in the account): an optional tick, not ticked by default, on all three enrolment forms (class link, school confirmation, family), with `enrol_notice_voices` in the notice; *Junior stories voices* on each child in *Your children* switches it on or off. Stored as consent control `voices` (migration 0032, notice version `1.0`); only the child's parent or guardian can change it.
   - **Who can record:** a learner signed in on the tab whose parent ticked it (the phone asks `my_voices` with the learner's session, and remembers the answer for offline use), or an adult signed in on the phone. Free play can't: the 🎤 shows `stories_voices_off` and ready-made sounds are used.
   - **Recording:** 🎤 on the chosen character; the microphone is on for at most 5 s (a Stop button and a bar), then released. The natural recording is decoded in memory only. The child taps voice pictures (🦏 🐭 🤖 🐝 👦 👧) to hear each cartoon voice, made on the phone with Web Audio (speed, a ring modulation that roughens the voice, a smoothing filter), then ✓ keeps only that cartoon voice as a small WAV (16 kHz mono) in the phone's IndexedDB, or ✗ throws it away. A voice used by another character in the story can't be chosen. Speak plays the kept line; without one, the ready-made sound.
   - **Deletion:** a learner's lines go when they sign out of the phone, when their session on the phone ends, and when their parent switches voices off (the next time the Stories page opens on a device they're signed in on); an adult's go when no adult is signed in. Taking a story away keeps its lines until then (they're not tied to a story).
   - **Testing on the previews (owner, 2026-11-29):** on the Access-protected drafts and pull-request previews only (`PREVIEW_VOICES=true` in the deploy workflow), a reviewer who isn't signed in can record as a grown-up, with a note saying so; production and the test build never do.
   - **The microphone is allowed for our own site on the Stories page only** (`_headers`: `microphone=(self)` for `/code/junior/stories/*` and its language versions); every other page keeps it off.
   - **Threat notes (§8, as built):** natural voice never written to storage, never uploaded, no AI; microphone released straight after recording and limited to one page; recording needs the parent's tick (checked by the database for the learner's own session); lines are per owner on the device and deleted on sign-out or withdrawal; the consent can only be changed by the child's guardian. The lawyer's review is a people check in the test plan; it doesn't block the build.
5. *(built 2026-11-29)* **Sets:** teacher and parent setting stories (S-5).
   - Owner approved the plan (2026-11-29). **Teachers and coaches** tick stories on each class in their account (*Junior stories set for them*), with the scene for a story that has a choice (My morning, Say no); **parents** do the same on their family group, which is a class with its guardians as staff. Stored in `class_story_sets` (migration 0033): class, story id, scene, who set it and when, nothing about a child.
   - A **learner signed in on the phone** gets the sets of all their classes (`my_story_sets`, with their own session), remembered for offline use; Retell shows them first with ★ and "Set for you", opens on the first one, in the scene set.
   - **Threat notes:** only the class's staff (or the family's guardians) can read or change a class's sets; a learner sees only their own classes' sets; story ids and scenes are checked by the database; nothing is stored on the child.
6b. *(built 2026-11-30)* **One voice at a time** (S-10): the owner's review found the helper voice talking over characters. Queue helper messages until every character sound has finished, then a short pause; newest message per kind only; cleared on ▶, Stop or leaving; a character speaking stops a helper message. Same on the Junior grid page. Browser test: a run with a recorded line and a sound followed by "Not yet" never has both sounding at once (the test checks the audio and speech start and end times).
    - Built: `apps/web/src/junior/one-voice.ts` holds helper messages while ▶ plays or any character line, sound or voice preview is sounding, then plays them after a 0.5 s pause; newest message per kind; cleared on ▶ and on leaving; a character starting stops a talking helper message. Messages are still shown to screen readers at once. Used on Stories and the Junior grid page (the robot's beep counts as a character). Unit tests, and a browser test that logs every start and end and checks the two never overlap.
6c. *(built 2026-12-02)* **One voice at a time on real phones** (S-10 a–f): the owner's retest found overlaps at ▶, at the end and on taps. Reserve a character's turn before loading its line; keep the story "playing" until every sound has ended; no spoken "Playing"; helper finished only when the speech engine is silent; characters wait for silence after a cancel. Browser tests with a slow line load and a slow speech engine (fakes), plus a people check on a low-end Android phone.
   - Built: (a) ▶ shows and announces "Here comes the story." to screen readers but never speaks it. (b) A character's turn is reserved before its line is read from the phone, so nothing can start while the line loads. (c) Retell, Make your own and the Junior grid page count as playing until the last line, sound or beep has ended, not when the last step is drawn. (d) The helper counts as talking until the speech engine reports silence (`speechSynthesis.speaking` and `pending`, checked every 100 ms, at most 10 s); an early "end" is ignored. (e) After the helper is cancelled, a character waits for silence, at most 300 ms, before its sound starts. (f) Only the newest waiting message is spoken once all is quiet; every message is still shown and announced at once. Tests: unit tests with a fake clock and a fake slow engine; a browser test with a recorded line that loads slowly (800 ms) and a speech engine that says "end" after 100 ms but talks for 1.5 s and is slow to cancel, checking no helper and character overlap, no character sound starts while the engine talks, and the end message comes at least the pause after the last sound. People check on a low-end Android phone: test plan B87.
6d. *(built 2026-12-02)* **Show where to go** (S-11): numbered flags on the stage for every `reach` and `place` picture in Retell, matching the strip numbers; place pictures in the strip; green when reached; flags on the printed sheet; screen-reader labels; build check. Browser test: story 1 shows flags 1 and 3 on the stage before ▶, both turn green with the solution.
6e. **Layout as the owner asked** (owner, 2026-12-03, after #228): order on the page from top to bottom: the **story stage**; then **the control bar right under the stage** (▶, undo, big screen; New and Save in Make your own); then **Characters**; then **the microphone (record a line, choose a voice) in the place the control bar had, directly under Characters**; then the cards (What happens). Same order on the big screen and in the tab order. Browser test at 360 px: after ▶ the stage and the control bar are both on screen without scrolling; after tapping a character the microphone is on screen without scrolling.
   - *Built (2026-12-03):* the control bar (New, Save, undo, remove, big screen, ▶) now comes straight after the stage, then Characters, the looks and the cards. **Owner change (2026-12-03, while building):** the microphone (record, choose a voice) goes **below the cards, under ×5**, not under Characters. The page order is the tab order. Browser test at 360 px: stage, control bar, Characters, cards, microphone from top to bottom; after ▶ the stage and ▶ are on screen.
6. *(built 2026-11-29)* **Big screen, offline, size and accessibility** pass (S-8, S-9). ⏸ Owner review.
   - **Big screen** button on Stories (as on Junior): bigger cards and strip, full screen where the browser allows it, and on a wide projector the stage stays beside the cards. **Offline:** the page, stories, saved stories, sets and kept lines all work after the first visit (browser tests). **Size:** 48.8 KB of the 60 KB CI budget (S-9). **Accessibility:** every picture has a spoken name; axe checks the English and isiZulu Stories pages; the whole flow works with the keyboard alone; characters jump instead of sliding when the phone asks for reduced motion. Screen readers and a real projector: test plan B72.

**If Claude Code already has stories work** (the owner mentioned some on 2026-11-28), it pushes it as a draft PR first, and the plan adapts to it.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-28 | First draft from the owner's brainstorm: Retell and Make your own, 8 stories, teacher and parent sets, city and neighbourhood scenes, six cartoon voices filtered on the device |
| 0.2 | 2026-11-28 | Approved by the owner; CAPS codes per `docs/caps-foundation-codes.md` |
| 0.3 | 2026-11-28 | Consent wording for voices (owner approved for building; lawyer review later in the test plan): optional tick at enrolment, changeable in the account |
| 0.4 | 2026-11-29 | Step 1 built: Stories page, scenes and characters as checked content, card rows and ▶ |
| 0.5 | 2026-11-29 | Step 2 built: Retell with the eight stories, picture strips checked in order, stars, props and places |
| 0.6 | 2026-11-29 | Step 3 built: Make your own saved on the phone, up to 10 per learner, named by their picture |
| 0.7 | 2026-11-29 | Step 4 built: voices (consent at enrolment and in the account, recording, six cartoon filters, deletion); owner: no adult natural-voice switch |
| 0.8 | 2026-11-29 | Step 5 built: teachers and parents set stories (migration 0033); "Set for you" first on the learner's phone |
| 0.9 | 2026-11-29 | Step 6 built: Big screen, reduced motion, keyboard and accessibility checks; size 48.8 KB of 60 KB |
| 0.10 | 2026-11-30 | Owner review: voices much clearer; S-10 one voice at a time (helper messages wait until characters finish), step 6b |
| 0.11 | 2026-11-30 | Step 6b built: one voice at a time (S-10) |
| 0.12 | 2026-11-30 | Owner retest: helper still overlaps at ▶, at the end and on taps; S-10 (a)–(f) make the rule hold on real phones; step 6c |
| 0.13 | 2026-12-02 | Owner review: the stage didn't show where the strip's flag is; S-11 numbered flags on the stage, place pictures in the strip; step 6d |
| 0.14 | 2026-12-02 | Step 6c built: one voice at a time on real phones (S-10 a–f) |
| 0.15 | 2026-12-02 | Step 6d built: numbered flags on the stage, place pictures in the strip, flags on the printed page (the browser's print). Two stories ended on their own start square, where a flag would be hidden: Busy bee now ends on the square above its start (Go up ×3), and the mouse starts one square further left, at its hole, and goes back next to it; neither needs more cards |
| 0.16 | 2026-12-02 | Owner review: ▶ and its row (undo, big screen; new and save in Make your own) move up under the characters, so the stage stays in view after ▶ on a phone; the microphone moves below the ×5 card |
| 0.17 | 2026-12-03 | Owner review: stories work; layout fix: the control bar moves directly under the story stage and the microphone takes its place under Characters (step 6e) |
| 0.18 | 2026-12-03 | Built step 6e; owner while building: the microphone goes below the cards (under ×5), not under Characters |
