# Spec: How-to guides inside the tools

> **Version:** 0.16 · **Date:** 2026-12-23 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-16, planning chat)
> Depends on: the electronics lab (`docs/specs/electronics-lab.md`, `lab_view`), Voice (`docs/specs/voice.md`), the AI helper (`docs/specs/M6-ai-helper.md`), modules, impact reporting. First tool: the electronics lab.

## 1. Purpose

The labs do a lot, so finding your way round them is hard, above all on a small phone. Help appears inside the tool at the moment it is needed, and the tool shows less until the learner is ready. No manual to read, no video to download.

## 2. Owner decisions (2026-12-16)

- **Help inside the tools,** in three layers: a first-time tour, *How do I…?* walkthroughs, and hints in context.
- **Show less at first:** tools reveal more as lessons move on.
- **A *Lab basics* lesson** before the first lab lesson.
- **One guide system for every complex tool,** the electronics lab first.

## 3. Requirements

| ID | Requirement |
|---|---|
| GD-1 | **One guide engine** in `packages/ui`: steps that highlight a real control on screen (the rest dimmed), with a short sentence, *Back*, *Next* and *Skip*; works by touch and keyboard, announced to screen readers, and never covers the control it points at. Every tool uses it; none builds its own. |
| GD-2 | **Guides are content:** `content/guides/<tool>/<id>.json` (steps naming a control by a stable `data-guide` id, words in `content/i18n`), checked at build (every named control exists in the tool, 3–8 steps, at most 25 words a step), reviewed and withdrawn like lessons, translatable. |
| GD-3 | **First-time tour:** about 5 steps the first time someone opens a tool on a device; skippable; replayable from the help button. Seen or skipped is remembered on the device only. |
| GD-4 | **How do I…?:** a help button on every tool opens a short list of tasks (for the lab: add a part, connect a wire, use the breadboard, switch views, run and stop, read the serial window, take a snapshot, hand it in). Each is a 3–6 step walkthrough on the real controls. The list shows only the tasks for what is visible at the learner's stage (GD-7). |
| GD-5 | **Hints in context:** a small *?* on each panel (one line, then *Show me* opens the matching walkthrough); empty-state hints (*Drag a part here to start*); error messages that say what to do next, building on the lab's explained mistakes. |
| GD-6 | **Read aloud and Junior:** every step can be read aloud (Voice VO-8, the phone's voice until a reviewed file exists). Junior tools get picture-only guides: a pointing finger and the control, no words. |
| GD-7 | **Show less at first:** each tool has stages (for the lab: 1 one view and a few parts; 2 all three views; 3 serial window and snapshots; 4 extension boards and other controllers). A lesson sets the stage (with `lab_view` where it locks a view); outside lessons a learner's stage follows the lessons they have done, and an adult or a learner in free play can choose *Show everything*. |
| GD-8 | **Lab basics lesson:** a short lesson before the first lab lesson (as *Microcontroller basics* comes before coding), Grade 4 and up, whose program and circuit checks tick off as the learner does each step; Junior gets a picture version. |
| GD-9 | **Printable:** each tool's guides print as a one-page cheat sheet (pictures with numbered callouts, no words in pictures, words from i18n) for classrooms without devices; a teacher guide per tool in the lesson's teacher notes. |
| GD-10 | **The AI helper knows the guides:** the helper's lesson context includes the guide for the tool on the page, so *How do I connect the buzzer?* gets the right steps and a *Show me* link. |
| GD-11 | **Low data, offline:** guides are text and highlights; at most a small animated SVG per task (under 20 KB), never video. Cached with the tool. |
| GD-12 | **Finding the hard parts without trackers:** anonymous counts of guides opened, completed and skipped, per tool and step, groups of 10 or more only, in the back office. No learner is linked to a count. The most-opened guides show where the tool needs a simpler design. |
| GD-13 | **Module switch:** Guides is a module with a platform switch and sub-switches (first-time tour, hints, counts); switching it off leaves the tools working. |
| GD-14 | **Other tools, in order:** electronics lab, simulator, code editor, Machines Try it, then for adults the event builder, the teacher's class tools and the back office. |

## 4. Threat notes

A guide pointing at the wrong control after a redesign (build check on `data-guide` ids, GD-2); counts that could single out a child (groups of 10+, nothing per learner, GD-12); a guide used to show children something unsafe (reviewed like lessons; safety notes stay on the lesson).

## 5. Acceptance criteria

1. Opening the lab for the first time on a phone starts a 5-step tour that can be skipped and replayed.
2. *How do I… connect a wire?* highlights the real pins in turn and finishes when a wire is made.
3. A Grade 4 learner at stage 1 sees one view and a few parts; the *How do I…?* list shows only the tasks for those.
4. Renaming a lab control without updating its guide fails the build.
5. A step is read aloud on request; a Junior guide has no words.
6. The lab cheat sheet prints on one A4 page.
7. No guide count is shown for a group under 10.

## 6. Work plan (queued in `docs/next.md`)

- GD-a: the engine, guides as content with build checks, the help button, first-time tour and *How do I…?* for the electronics lab (GD-1 to GD-4, GD-11, GD-13).
- GD-b: hints in context, stages in the lab, the *Lab basics* lesson (GD-5, GD-7, GD-8).
- GD-c: read aloud, Junior picture guides, cheat sheet and teacher guide, the helper, counts (GD-6, GD-9, GD-10, GD-12).
- GD-d: the other tools in GD-14's order.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-16 | First draft from the planning chat (owner, 2026-12-16) |
| 0.2 | 2026-12-17 | GD-a built: the engine's logic in `packages/ui/src/guide.ts`, its screen part in `apps/web/src/components/GuideHelp.svelte` (every tool mounts it); guide files carry `status` and `reviewed_by` like circuits, and a task may name `done_when` (what the tool reports, e.g. `wire`) to end when the learner has done it. The highlighted control stays usable, the rest dimmed; a control taller than the screen starts just below the bubble. The guides module (migration 0264) has the tour sub-switch now; hints and counts come with GD-b and GD-c. Review in the back office is GD-a2 |
| 0.3 | 2026-12-17 | GD-b1 built: the lab's stages (GD-7) in `apps/web/src/lab/stage.ts`. Stage 1 is the Breakout view (where the lab opens first, EL-f2) with five parts; a lesson's `lab_stage` sets the stage and raises the device's (kept on the device only, never sent); *Show everything* is a choice kept on the device; a guide step whose control is hidden is skipped, and *How do I…?* lists only the tasks at or below the stage. GD-b is split into b1 (stages), b2 (hints) and b3 (*Lab basics*) |
| 0.4 | 2026-12-17 | GD-b2 built: hints in context (GD-5). A guide file may carry one `hint` (`at`: a panel's `data-guide` id, `say`: a word key, at most 15 words; never on a tour, one per panel per tool, checked at build). The *?* is named *Hint* and described by its task's title; *Show me* starts that task. Empty-state hints use the same *Show me*. Error messages: the lab's explained mistakes already say what to do next (most with *Fix*), so nothing new there. Behind the guides module's sub-switch `guides_hints` (migration 0265) |
| 0.5 | 2026-12-17 | GD-b3a built: the *Lab basics* lesson (GD-8), `p2-labbasics-01`, at stage 1 on the breadboard; its checks are the lab's step-by-step guide (EL-24), each step ticked as it is built, and the circuit's challenge. It comes before *Light an LED safely*. The Junior picture version is GD-b3b |
| 0.6 | 2026-12-17 | GD-a2 built (GD-2): guides reviewed in the back office (*Guides*, migration 0266, checklist: the steps point at the right controls, plain and short words, the stage fits, nothing unsafe shown to children; no build test), each named `<tool>-<file>` (e.g. `lab-add-part`; a tool's folder is one word, checked at build). Approving publishes; the back office merges status-only changes. A withdrawn guide leaves the live site (the tour or *How do I…?* list simply omits it). Translations: a guide's words are keys in `content/i18n`, translated with the language's other words; the guide's page shows them in each language and flags those still in English, and each language's page counts them as *Guides in the tools* |
| 0.7 | 2026-12-17 | GD-c1 to GD-c4 built. Read aloud on every step and hint (GD-6, reviewed recording or the phone's voice). The printable teacher guide per tool, `/guides/<tool>/print/` (GD-9; a picture with numbers only, a key, each guide's steps; print kind `guide_sheet`, migration 0268). The helper gets the lesson's live guides and an answer can carry one, shown as *Show me* (GD-10; on a lesson page it opens the lab first). Counts (GD-12, migration 0269): opened, completed and skipped per tool, guide and step, queued on the device and sent signed out with only the month; *Guides → Guide counts* shows counts under the minimum group size as "fewer than 10"; behind the guides module's sub-switch `guides_counts`. GD-c5 (Junior picture guides) waits with GD-b3b |
| 0.8 | 2026-12-17 | GD-d1 built: the simulator is the second tool (`sim`). Its *How do I…?* tasks point at the simulator's controls (`sim-run`, `sim-screen`, `sim-gestures`, `sim-sensors`, `sim-outputs`, `sim-views`); *Help* sits beside the on-screen micro:bit on `/code/`. Its first-time tour is GD-d1b |
| 0.9 | 2026-12-17 | GD-d2 built: the code editor is the third tool (`code`), its tasks pointing at `code-search`, `code-tabs`, `code-workspace`, `code-python`, `code-name`, `code-programs`, `code-download` and `code-actions`. With two tools on `/code/`, the simulator's button reads *Simulator help*; both sit in one row above the simulator |
| 0.10 | 2026-12-17 | GD-d3 built: Try it is the fourth tool (`tryit`), its tasks pointing at `tryit-levels`, `tryit-machine`, `tryit-predict`, `tryit-controls`, `tryit-sliders`, `tryit-measures` and `tryit-challenges`; *Machine help* sits by each machine's name (the menu ids are numbered, so a page with several machines keeps them apart), and the back office tries the guides on `/machines/crank/`. The code editor loads Help after it opens (GD-d1, GD-d2), keeping the guide engine and the voice code out of the editor's chunk. |
| 0.11 | 2026-12-18 | GD-d1b built: the on-screen micro:bit's first-time tour on `/code/` (5 steps: the board, Run and Stop, shake and tilt, sensors, pins and motors), in `content/guides/sim/tour.json`, behind `guides_tour`; it starts at the learner's first tap or key in the simulator, not by itself once the simulator has loaded (a bubble arriving seconds after the page would startle, and slowed the page's Lighthouse score); seen or skipped remembered on the device only, and *Show me round again* in *Simulator help*. Browser tests start with it seen (`simTourSeen`), so it never covers the editor in other tests |
| 0.12 | 2026-12-18 | GD-d4a built: the teacher's class tools are the fifth tool (`class`), its tasks pointing at `class-link`, `class-code`, `class-signin`, `class-progress`, `class-handins`, `class-collect`, `class-rooms`, `class-junior` and `class-modules`; *Help* sits inside each class on `/account/`, scoped to that class, and the back office tries the guides on `/account/`. The event builder and the back office follow (GD-d4b, GD-d4c) |
| 0.14 | 2026-12-18 | GD-d4c built: the back office is the seventh tool (`admin`). It runs no page scripts, so its guides are a plain page, *How do I…?* (`/help/`, in the menu for everyone with a role): each step's words and *Show me*, a link that opens the page with the control and outlines it (`:target`); a control on one item's page (one lesson) links to the list. Four tasks: review a lesson, switch part of the site on or off, take something off the live site, give someone a role (`admin-lessons-list`, `admin-lesson-read`, `admin-lesson-decide`, `admin-lesson-merge`, `admin-site-parts`, `admin-site-save`, `admin-legal-switches`, `admin-withdraw-what`, `admin-withdraw-why`, `admin-withdrawn-now`, `admin-people-grant`, `admin-people-list`, `admin-profile-name`). Drafts are left out; guides in review show, marked, as their readers are their reviewers. The site's build checks every control against the back office's pages; the Worker gets the guides, their words and the withdrawn list when it is built (`apps/admin/guides-plugin.ts`). Never on the public site |
| 0.13 | 2026-12-18 | GD-d4b built: the event builder is the sixth tool (`event`), its tasks pointing at `event-format`, `event-template`, `event-dates`, `event-entry`, `event-visibility`, `event-save`, `event-brand`, `event-terms`, `event-judges`, `event-open`, `event-invite`, `event-results` and `event-stats`; *Help* in the set-up form offers *Make an event*, and *Help* on each event's card the other two, scoped to that event; the back office tries the guides on `/competitions/` |
| 0.15 | 2026-12-20 | GD-c5 built: Junior picture guides (GD-6). `content/guides/junior/tour.json` on `/junior/code/` (tool `junior`): a pointing finger and a ring on each control (missions, board, blocks, row, play), dots and a big arrow; no words on screen, each step's sentence read by Junior's voice when the speaker is on and given to screen readers; opened by the pointing-hand button, never by itself; steps whose control isn't on screen for the mission are skipped. In review (drafts preview until published). Icons Point and Next added to the icon map (brand.md 1.28) |
| 0.16 | 2026-12-23 | GD-b3b1 built: the lab's picture guide for Junior lessons (GD-8, GD-6). `content/guides/labjunior/tour.json` (tool `labjunior`): on a Junior lesson's lab (phase 0) Junior's picture guide (a finger and a ring, dots and a big arrow, no words on screen; each step read aloud when voice is on and given to screen readers) takes the place of the worded Help, pointing at the parts row, the board, the wire, *Build it step by step* (`data-guide="steps"`) and the status box; steps the lab isn't showing (the wire in a Breakout-locked lab) are left out. Reviewers try it on the drafts preview's lab with `?junior`. The Junior lesson itself is GD-b3b2 (planning chat: Junior lessons must name a mission today) |
