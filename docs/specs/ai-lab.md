# Spec: AI Lab

> **Version:** 0.30 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-17, planning chat)
> Builds on: Cyber, Machines and Electronics formats (`docs/specs/cyber.md`, `docs/specs/machines.md`, `docs/specs/electronics.md`), the block editor and simulator (M3, M4), controller profiles (`content/controllers`, ADR-0030), modules (`docs/specs/modules.md`), Voice (`docs/specs/voice.md`), the submissions face check (SUB-1c1), CAPS reference (`content/caps`), teacher course *AI and robotics with CAPS* (`docs/specs/teacher-pd.md`).
> Inspired by micro:bit CreateAI (train a model on movement, use it in code). We build our own: CreateAI lives on another site and runs its models in MakeCode, and we use MicroPython and our own domain.

## 1. Purpose

Let every learner train a small AI model themselves, use it in a robot program and understand what AI is, with or without a micro:bit. **AI Lab** is its own place on the site (`/ai/`), next to Cyber and Electronics, not a page inside Code.

## 2. Owner decisions (2026-12-17)

1. AI Lab is its own menu item (in *Menu*, next to Electronics and Cyber) and gets a tile on the home page, so visitors see it at first sight. Nothing is added to Code's menu.
2. **Junior** and **AI Lab** each have an on/off switch in the back office.
3. Build everything: movement, drawing, words, sensors, prediction, robots that learn, understanding AI, unplugged, Junior. **Sound and camera too, each behind its own switch.**

## 3. Where it lives

| ID | Requirement |
|---|---|
| AI-1 | **`/ai/`** in *Menu* next to Electronics and Cyber (the bottom bar keeps its five items at 360 px). Three sections: *Train it*, *Robots that learn*, *Understand AI*, plus *Unplugged* (printable). |
| AI-2 | **Home page tiles:** a row of big tiles for Machines, Electronics, Cyber, AI Lab and Junior, so each is one tap from the home page. A tile is hidden when its module is off. |
| AI-3 | **Modules** (`docs/specs/modules.md` §4): `ai_lab` (Core: the whole tab), `ai_lab_sound` (Add-on + legal switch `ai_lab_sound`), `ai_lab_camera` (Add-on + legal switch `ai_lab_camera`); both depend on `ai_lab`. **Junior** keeps its Core module `junior`. Both `ai_lab` and `junior` have a **platform switch** on the back office's platform switches screen (MOD-8), off or on with a reason in the audit log; when off, the tab, home tile, lessons and blocks disappear and nothing is deleted (MOD-14, MOD-15). Being Core, they are never sold or withheld from one organisation. |
| AI-4 | **Use it in code:** a trained model opens in the block editor with its own blocks: *when the AI sees [move]*, *the AI's guess*, *how sure it is (%)*, and a *sure enough at* setting. The editor's own menus don't change. |
| AI-5 | Lessons can list the AI topics and trainers they use (`ai: []` in front matter, like `cyber: []`); topics link back to their lessons. |

## 4. Train it

Every trainer follows the same steps and screens: **choose what to teach** (2–6 classes with a name and picture) → **collect samples** (at least 5 per class, live graph or preview) → **train** (seconds, on the device) → **test** (live certainty bars per class, the *sure enough* slider) → **improve** (add or remove samples, retrain) → **use it in code** or save.

| ID | Requirement |
|---|---|
| AI-6 | **On the device only.** Samples and models are made and kept on the device (IndexedDB), never uploaded; no server, no AI provider. A model can be saved into a program file (numbers only) and shared like a program. Works offline after first load. |
| AI-7 | **Movement:** from the **phone's own motion sensor** (no board needed) or a micro:bit (V1 or V2) over USB or Bluetooth. A strap-on mode for wrist or ankle. Models for movement run **on the micro:bit V2 itself** in MicroPython (small features plus a small model as data in the program), so the robot works away from the phone. Pico and ESP32 versions where their controller profile has a motion sensor. |
| AI-8 | **Drawing:** draw a shape on screen a few times per class (circle, star, arrow, own shapes); recognised as you draw. No camera and no microphone. Junior-friendly. |
| AI-9 | **Words:** type or pick example messages for each class (for example *scam* and *safe*, *happy* and *sad*); a tiny word model learns them. **Scam detector** project linked to Cyber. Typed words stay on the device and are never stored after the session unless saved as a lesson example by the learner. |
| AI-10 | **Sensors:** light, temperature, loudness level (a number, never a recording), compass and button data from the micro:bit or phone, for questions like *day or night*, *too noisy*, *door open*. Runs on the micro:bit V2 too. |
| AI-11 | **Prediction:** enter or collect numbers (plant height by day, cost of parts) and fit a line or a simple curve; predict the next value and see how wrong it can be. |
| AI-12 | **Sound** (module `ai_lab_sound`, legal switch): sounds like clap, knock, whistle, a bell. The sound is turned into numbers on the device as it comes in; **the raw audio is never stored, saved or uploaded**, and nothing is played back. Speech and words are out of scope (no voice recognition). Off for children unless the switch is on, the teacher (or parent, for families) switches it on for the class or child and a parent has consented; adults can use it once the switch is on. A clear microphone-on light while listening; listening stops when the screen is left. |
| AI-13 | **Camera** (module `ai_lab_camera`, legal switch): **objects only** (sort recycling, leaves, parts in the kit). Each frame is turned into numbers on the device by a small image model served from our own domain; frames and thumbnails are kept only in memory during the session and never saved or uploaded. **Faces are refused:** the face check from submissions (SUB-1c1) runs on every sample, and a sample with a face is dropped with a plain message. Children only when the switch is on, the teacher (or parent) switches it on and a parent has consented; rear camera by default. Camera-on light; the camera stops when the screen is left. |
| AI-14 | **Phone as the brain:** for sound and camera models (too big for a micro:bit), the phone runs the model and sends the result to the micro:bit over USB or Bluetooth (*when the AI sees [can] → sort left*), so a robot can use them while connected. |
| AI-15 | **Model card:** every trained model shows what it was trained on (classes, samples per class, who it was tested on) and a reminder: *This AI only knows the examples you gave it.* |

## 5. Robots that learn (simulator)

| ID | Requirement |
|---|---|
| AI-16 | **Maze learner:** a robot tries a maze in the simulator, earns points for progress and loses them for bumps, and gets better each round (learning by reward); learners watch the score rise and change the rewards. A world in `content/worlds`, and a possible competition category (competitions spec). |
| AI-17 | **Path finding:** the robot finds the shortest path through a grid, step by step, with the search shown. |
| AI-18 | **Self-tuning line follower:** the robot adjusts its own turning to stay on the line, learners see the numbers change. |

## 6. Understand AI

| ID | Requirement |
|---|---|
| AI-19 | **AI topics** in `content/ai/<id>/` (same engine and review flow as Cyber: How it works, Red flags, Do this instead, If it already happened, where it fits; no stand-ins), with history facts, CAPS codes, translations and Read to me (Voice). Starting list: what AI is (and isn't); how AI learns from examples; data and more data; bias and fairness; testing and how sure is sure; when not to trust AI; how chatbots work; fake pictures, videos and voices (linked to Cyber); privacy and who owns your data; AI at home, school and work; AI jobs and careers in South Africa; robots and AI together. |
| AI-20 | **Guess the next word:** build a tiny next-word model from sentences the class types, to show how chatbots predict words. Sentences stay on the device. |
| AI-21 | **Lessons:** AI lessons in PRIMM form for Grades 4–9 and adults (movement trainer, gesture-steered robot, step counter, fall alarm, rhino collar that tells grazing from running, scam detector, recycling sorter, maze learner), each with assessment *I can* items, before-and-after checks on key lessons, and evidence for submissions. |

## 7. Unplugged and Junior

| ID | Requirement |
|---|---|
| AI-22 | **Unplugged** (printable, counted in paper use): a paper "brain" made of decision cards; a human decision tree; *Is it AI?* sorting cards; a "train your partner" game with picture cards. For schools without devices. |
| AI-23 | **Junior AI** (inside the Junior tab, picture-only, voice): a two-move trainer (shake or still), a two-shape drawing trainer, and *Is it AI?* picture cards. Shown only when both `junior` and `ai_lab` are on. Sound and camera never appear in Junior. |

## 8. Teachers, reports and kit

| ID | Requirement |
|---|---|
| AI-24 | **Teacher notes** per lesson and a link to the *AI and robotics with CAPS* course; a class view of who has trained a model (counts and badges, never the samples). |
| AI-25 | **Badges:** *AI Trainer* (first model used in code), *Fair Tester* (tested on someone else), *Robot Coach* (maze learner). |
| AI-26 | **Impact reporting:** counts of models trained by kind, lessons done and before-and-after checks, groups under 10 hidden; never samples, words, sounds or pictures. |
| AI-27 | **Kit:** a wrist and ankle strap with a case for the micro:bit and battery holder in the parts catalogue, kit lists and class kit (kit design rules). |

## 9. Threat and privacy notes

- **No personal data leaves the device:** movement, drawing, words, sensors, sound features and camera features stay on the phone; no uploads, no AI provider, no server. A shared program carries only the model's numbers and class names; class names are checked by the automatic safety check (`packages/safety`) before a program is shared.
- **Sound and camera** are the two places a child's voice or face could be captured. Both are off until the lawyer signs off (legal switches), raw audio and frames are never stored, faces are refused, speech is out of scope, and children need the teacher's switch and a parent's consent (CLAUDE.md §7; children's voices never recorded or uploaded).
- **Shared devices:** samples and models are tied to the profile on the device and cleared with it; a *clear my samples* button on every trainer.
- **Dependencies:** any image or sound model is served from our own domain, lazy-loaded only when the trainer opens, with its size, licence and low-end Android check recorded in the PR (CLAUDE.md §5).
- **Misuse:** words and drawings could be rude; nothing is public unless shared through the community library, which judges it as usual.

## 10. Acceptance criteria

1. With `ai_lab` on, *AI Lab* appears in *Menu* and as a home tile; switched off on the back office's platform switches screen, both disappear and the editor's AI blocks are hidden; switched on again, saved models are still there.
2. Switching `junior` off on the same screen hides the Junior tab, its home tile and Junior AI.
3. On a phone with no micro:bit, a learner trains *wave* and *still* from the phone's motion sensor, sees certainty bars, and uses *when the AI sees [wave]* in a program.
4. A movement model downloaded to a micro:bit V2 recognises the moves with the phone disconnected.
5. A drawing model recognises a circle from a star; a scam detector sorts a new message.
6. With `ai_lab_sound` off, the Sound trainer isn't shown; with it on, a child without the teacher's switch and parent consent can't open it; nothing playable or audio file exists on the device after training.
7. With `ai_lab_camera` on, a sample showing a face is refused; no image is saved after the session.
8. The maze learner's score rises over rounds in the simulator.
9. Offline after first load, every trainer except camera and sound model downloads still works; nothing is sent to a server while training (checked in an end-to-end test).

## 11. Work plan (queued in `docs/next.md`)

- AI-a: the tab, home tiles, modules and platform switches for `ai_lab` and `junior`, model storage, the shared trainer screens, blocks *when the AI sees* (AI-1 to AI-6, AI-15).
- AI-b: movement from the phone and micro:bit, running on the micro:bit V2, strap (AI-7, AI-27).
- AI-c: drawing, words and the scam detector, prediction (AI-8, AI-9, AI-11).
- AI-d: sensors, and the phone as the brain (AI-10, AI-14).
- AI-e: robots that learn in the simulator (AI-16 to AI-18).
- AI-f: Understand AI topics, next-word game, lessons, unplugged cards, Junior AI, badges, teacher notes, reports (AI-19 to AI-26).
- AI-g: sound, behind `ai_lab_sound` (AI-12).
- AI-h: camera, behind `ai_lab_camera` (AI-13).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-17 | First draft from the planning chat (owner, 2026-12-17) |
| 0.2 | 2026-12-18 | AI-a1 built: the tab, switches, modules and `ai` in lesson front matter (Claude Code) |
| 0.3 | 2026-12-18 | AI-a2a built: the model (nearest class average, each number scaled by how much it wobbles inside a class; certainty from one over the distance squared) and its storage on the phone (Claude Code) |
| 0.4 | 2026-12-18 | AI-a2b built: the shared trainer screens (classes, collect, test with certainty bars and *sure enough*, the model card) and the drawing trainer at `/ai/draw/` (each drawing becomes 32 numbers: 16 points, centred and scaled) (Claude Code) |
| 0.5 | 2026-12-18 | AI-a2c built: a model travels inside the program (`ai`: kind, group names and pictures, the numbers a guess needs; no examples), four AI blocks in their own toolbox group, *Use it in code* from a trainer, `rfa_ai.py` on the micro:bit; movement's numbers fixed now (the average and wobble of x, y and z over half a second) so AI-b's trainer and the micro:bit match (Claude Code) |
| 0.6 | 2026-12-18 | AI-b1 built: the movement trainer on `/ai/move/` with the phone's motion sensor, readings in micro:bit units and axes so a model runs on the micro:bit unchanged; the micro:bit as the sensor follows in AI-b2 (Claude Code) |
| 0.7 | 2026-12-18 | AI-c1 built: the word trainer on `/ai/words/` (scam and safe to start, example messages, words hashed into 64 counts so the model holds no words; *sure enough* starts at 55% for words) (Claude Code) |
| 0.8 | 2026-12-18 | AI-c2 built: prediction on `/ai/predict/` (least-squares line or parabola, the next value, how wrong it can be on the learner's own numbers; a canvas chart with a table that says the same) (Claude Code) |
| 0.9 | 2026-12-18 | AI-d1 built: the sensors trainer on `/ai/sensors/` and the micro:bit as a sensor for movement (AI-b2a), through a sensor sender block that prints readings over USB; six sensor numbers (light, temperature, loudness level, magnet, buttons A and B, averaged over half a second) worked out the same on the phone and the micro:bit (Claude Code) |
| 0.10 | 2026-12-18 | AI-d2 built: the phone as the brain by USB (`ai:<group>,<how sure>` lines read by `rfa_ai.py`; only the group and certainty leave the phone) (Claude Code) |
| 0.11 | 2026-12-18 | AI-e1 built: robots that learn on a grid at `/ai/robots/` (path finding step by step, AI-17; a maze learner with rewards the learner sets, AI-16); the line follower (AI-18) is AI-e2 (Claude Code) |
| 0.12 | 2026-12-18 | AI-e2a built: the self-tuning line follower at `/ai/line/` (hill climbing on the turn, every try a simulator run, AI-18); the tuning world and competition category are AI-e2b (Claude Code) |
| 0.13 | 2026-12-18 | AI-f1 built: guess the next word at `/ai/next/` (a bigram model from the class's sentences, top three guesses, writing on by the top word or by chance, AI-20) (Claude Code) |
| 0.14 | 2026-12-18 | AI-f2a built: Understand AI topics in `content/ai` on the shared topic engine, `/ai/topics/`, three drafts for review (AI-19) (Claude Code) |
| 0.15 | 2026-12-18 | AI-f2b built: Understand AI topics in the back office (review checklist, migration 0278, withdraw) (Claude Code) |
| 0.16 | 2026-12-18 | AI-f2c: the other nine Understand AI topics as drafts for review (AI-19) (Claude Code) |
| 0.17 | 2026-12-19 | AI-f3a: four AI lessons; `ai: []` names AI topics too; AI lessons hidden while the AI Lab is off (AI-3, AI-5, AI-21) (Claude Code) |
| 0.18 | 2026-12-19 | AI-f3b: the other four AI lessons (AI-21) (Claude Code) |
| 0.19 | 2026-12-19 | AI-f4a: the three AI badges as lesson badges (AI-25) (Claude Code) |
| 0.20 | 2026-12-19 | AI-f5a: AI Unplugged cards, four printable activities counted in paper use (AI-22; migration 0279) (Claude Code) |
| 0.21 | 2026-12-19 | AI-f6a: models trained counted anonymously for impact reports (AI-26; migration 0280) (Claude Code) |
| 0.22 | 2026-12-19 | AI-f7a: AI lessons and the AI Lab link teachers to the AI and robotics course (AI-24) (Claude Code) |
| 0.23 | 2026-12-19 | AI-f7b: the class view of AI in class progress: AI lessons done and AI badges, counts only (AI-24) (Claude Code) |
| 0.24 | 2026-12-19 | AI-f8a: Junior AI, *Teach the computer* in the Junior tab: two moves or two shapes with pictures, five examples each, then try it (AI-23); the *Is it AI?* picture cards wait for their pictures (Claude Code) |
| 0.25 | 2026-12-20 | AI-e2b1: the *Twisty line* world (`content/worlds/twisty-line.json`, in review) as a second track on `/ai/line/` and in the compete Worker's list; the tuned follower category (AI-e2b2) waits for the planning chat (Claude Code) |
| 0.26 | 2026-12-20 | AI-g1: the sound trainer at `/ai/sound/` behind `ai_lab_sound` (migration 0318: `ai_sound_check`, the class switch, the parent's consent); sound read as pitch bands only, never kept; signed-out people sign in first, because the page can't tell a child from an adult (Claude Code) |
| 0.29 | 2026-12-20 | AI-h2: the teacher's *Learners may use the AI Lab camera trainer* class switch (also for a family group) and the parent's *Camera trainer in the AI Lab* consent on the Children page, shown only while `ai_lab_camera` is on (Claude Code) |
| 0.28 | 2026-12-20 | AI-h1: the camera trainer at `/ai/camera/` behind `ai_lab_camera` (migration 0321, the same gate as sound). Its "small image model" is worked out on the phone (61 numbers: colours, light and dark, edge directions, from a 48 by 48 square), so nothing is downloaded. The face check runs on every picture; a face at least 5% of the picture's short side leaves it out, and no face check means no pictures (Claude Code) |
| 0.27 | 2026-12-20 | AI-g2: the teacher's *Learners may use the AI Lab sound trainer* switch in the class settings (also for a parent's family group) and the parent's *Sound trainer in the AI Lab* consent on the Children page, both shown only while `ai_lab_sound` is on (Claude Code) |
| 0.30 | 2026-12-20 | AI-f8b: *Is it AI?* picture cards in Junior AI: twelve pictures without words (`content/ai/is-it-ai/pictures/`, AI-drawn, `cards.json` in review), checked at build (all twelve, no words, no scripts); a child sorts each picture into *learns from examples* (five dots) or *follows fixed rules* (a fixed pattern), with a tick or a cross and a score at the end. Shown on the drafts preview until a person reviews the pictures and sets `reviewed_by` and `published` (AI-23) |
