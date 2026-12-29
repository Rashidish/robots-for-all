# Spec: Code editor redesign (CE-R)

> **Version:** 1.2 · **Date:** 2026-12-29 · **Owner:** Rashid Ishmail · **Status:** Approved by the owner (2026-12-29 00:18: "Top priority, starting now")
> Written by the RaF Marketing chat; queued by the planning chat. Mock-up (design canvas, private to the owner): https://claude.ai/artifact/EWQcsuCUtunAFkQB6Zhg3g (boards "Editor redesign: try it", "Editor: after Run", "Editor: block drawer", "Editor: More sheet", "Editor: send to micro:bit", "Editor redesign on a laptop").
> **Owner instructions for Slice 1 (2026-12-29):** build it tonight and put it on the drafts site for review in the morning; keep every current feature; **keep today's block colours** until the owner confirms the new ones (§7); measure the page's data size before and after, and report both.

## 1. Why

`/code/` is the page learners will use most, and today it feels clumsy:

- On a phone it is a long web page rather than a tool. The logo bar and the app bar take about 140 px. The block area gets about a third of the screen. The simulator and about 12 controls stack below it, then the site footer.
- Learners scroll up and down between their blocks and the Run button. Run is a small outlined button in the middle of the page.
- Dragging small blocks on a small phone is the main cause of mistakes.
- Buttons are styled several different ways, with browser-default dropdowns and checkboxes.

**Goal:** keep every feature, and make the page a full-screen workspace where "change, run, see" is one thumb movement.

## 2. Scope

- In scope: `apps/web/src/pages/code/index.astro`, `components/CodeEditor.svelte`, `components/Simulator.svelte` and `SimSensors.svelte` (as needed), and `packages/blocks/src/colours.ts` (only after §7 is confirmed).
- Out of scope: the Junior picture editor, the block set itself, the interpreter and Python logic, and `/code/lab/`. No feature is removed.

## 3. Phone layout (360–480 px wide)

From top to bottom:

1. **No site chrome (CE-1).** On `/code/` the logo bar, app bar, site footer and bottom menu are hidden. BaseLayout gets a `tool` mode for this. The intro text and the Nuggets link move to Help in the More sheet.
2. **Toolbar, 56 px, petrol `#0D6477` (CE-2).** Left to right: Back; the program name (tapping it renames the program), with "Saved on this phone" and a tick under it; Send to micro:bit (USB icon); **⋯ More**. All buttons at least 44 px.
3. **Mission strip, 52 px, `#FFF6D6` (CE-3).** Only when the editor is opened from a lesson, a Nugget or a challenge: the goal ("Drive a square, then smile") and, on the right, the existing program checks as pills (Runs, Reaches the goal, Number in range), each turning petrol with a tick as it passes.
4. **Workspace (CE-4).** The Blockly canvas fills the rest of the screen on a dotted grey `#F6F7F8` background. A small Blocks | Python switch sits top right; in Python stage 1 (Read) the Python view is read-only.
5. **Floating controls (CE-5)**, above the drawer bar: Undo and Redo bottom left, each 48 px; **Run bottom right**, gold `#F7C11A`, text `#3B2E05`, 60 px tall, play icon and the label "Run", always in the same place.
6. **Drawer bar, 76 px, white (CE-6).** A row of category chips that scrolls sideways, each with a colour square and a name. Tapping a chip opens the **block drawer**, a bottom sheet about 400 px tall, listing that category's blocks at full size, with search across all blocks and **Show all**. From a lesson, only that lesson's categories and blocks show at first; **Show all** reveals the rest.
7. **Bona tip toast (CE-7).** Above the controls when a check fails or a common mistake happens, reusing Bona's error tips from the Nuggets work, in plain words.

### Sheets and panels

All slide up and close with a swipe down, the ✕ button or a tap on the dimmed background.

- **Robot world panel after Run (CE-8).** Run slides up a panel about 430 px tall (about half the screen), so the top of the program stays visible. It holds the existing simulator with a robot world / micro:bit view, a title that sums up the result ("Your car drove a square"), **Run again** (gold), **On my micro:bit** (opens the send sheet) and **⌄ Blocks** (back to the full workspace).
- **More sheet ⋯ (CE-9).** Everything on the page today, nothing dropped: Test sound; Sensors and motors (shake and More moves, Sensors, Robot sensors, the motor readout); Add a second micro:bit; Say blocks out loud (toggle); Talk to my other tab (toggle); Download .hex; My programs; Build together; Help and Simulator help, plus the video guide; Program name. Any other control on today's page that isn't listed here goes in the More sheet too.
- **Send to micro:bit sheet (CE-10).** Four steps, each ticked off as it finishes: 1 Plug in your micro:bit; 2 Connect (WebUSB picker); 3 Sending your program, with a progress bar; 4 Done, press reset. A single gold button moves through the steps; if the cable fails, "Download .hex instead". Errors in plain words.

## 4. Tap to add (CE-11, the main fix for phones)

- Tapping a block in the program **selects it** and shows a gold ring.
- Tapping a block in the drawer **adds it straight after the selected block**: inside a loop or `if` if the selected block is one, otherwise at the same level. The drawer closes and the new block becomes the selected one.
- Dragging still works.
- A long press on a block opens a small menu: Duplicate, Delete, Move up, Move down.
- Blocks on phones are at least 44 px tall (raise Blockly's zoom or renderer sizes).
- Undo and Redo always visible.

## 5. Laptop and tablet, ≥ 768 px (CE-12)

One screen, no scrolling, no bottom menu. Toolbar: back, logo, program name with "Saved", the mission strip in the middle, then Send to micro:bit, ⋯ and a gold **Run**. Columns: categories with search; the flyout of blocks; the workspace; on the right (about 440 px) the robot world (Car | micro:bit) on top and "The same code in Python" underneath. Undo, Redo and Bona's tip float at the bottom of the workspace.

## 6. Behaviour (CE-13)

- **Saving is automatic,** with "Saved on this phone" or "Saved on this computer". Offline works as today.
- **The simulator loads on the first Run** (or the first time the robot world opens), not with the page.
- **The Python view loads when first opened.**
- **Sound, Build together and the second micro:bit load when first used.**
- **Reduce motion:** sheets appear without sliding and the robot trace shows at once.
- **Light only, as now.**
- **Keyboard and screen readers:** every control has a label; sheets trap focus and Esc closes them; Ctrl+Enter runs.
- All new words through i18n.

## 7. Block colours (CE-14, waiting on the owner)

Today's blocks keep MakeCode-style category colours (owner decision 2026-11-22; orange replaced 2026-12-07). The mock-up uses a brand-tuned set:

| Category | Colour |
|---|---|
| Events | gold `#F7C11A`, text `#3B2E05` |
| Move | `#0D6477` |
| Loops | `#2D919C` |
| Logic | `#3D6DAA` |
| Display | `#7457A6` |
| Sensors | `#A8487A` |
| Sound | `#4C8452` |
| Others (Math, Variables, Radio and the rest) | from the same family; Claude Code proposes them and checks contrast |

**Build only after the owner confirms it replaces the 2026-11-22 decision.** Until then keep today's colours. White text on each colour must reach 4.5:1.

## 8. Data limits (CE-15)

Measured on main (812cef72), compressed: the `/code/` first visit downloads about **359 KB** over 56 files, plus the simulator (not measured). Biggest: Blockly 190 KB, the Python editor parts (`editor-vendor`) 57 KB, Svelte 24 KB, program-core 20 KB, the page 19 KB.

- **Pages** (Home, Lessons, Machines…): the first screen under 150 KB, or under 50 KB in lite mode.
- **Tools** (code editor, simulator, electronics lab): about **300 KB on first open**, then **0 KB from the offline cache**; only updates download.
- **Deferring** the simulator, the Python editor and `tryit` should bring the first open to about 280 KB (estimate: measure and report the real number).
- **Trimming Blockly** to the blocks and languages we use: measure the saving; do it only if safe.
- **Lite mode:** before the first download, "About 0.3 MB once, then works offline", with Continue.
- **CI:** a size check for `/code/` so it can't quietly grow.
- **Every slice reports the `/code/` first-visit size before and after** (compressed, files and KB), in its PR.

## 9. Order of work

1. **Slice 1 (CE-R1, tonight):** tool mode with no chrome (CE-1); the toolbar (CE-2); the gold Run button and Undo/Redo (CE-5); the robot world panel, loaded on the first Run (CE-8 and the simulator part of CE-13); the drawer bar and block drawer (CE-6, without the lesson filter); the More sheet with every existing control (CE-9). On the drafts site.
2. **Slice 2 (CE-R2):** tap to add with the long-press menu (CE-11); the send-to-micro:bit sheet (CE-10); the mission strip wired to the program checks (CE-3); Bona's tips (CE-7); the lesson-only blocks filter (CE-6).
3. **Slice 3 (CE-R3):** the laptop and tablet layout (CE-12); the rest of deferred loading with the size check in CI (CE-13, CE-15); the lite-mode notice; the new block colours once the owner says yes (CE-14).

## 10. Acceptance (people checks in `docs/test-plan.md`)

On a budget Android phone at 360 px, light mode, with TalkBack:

- **Time to first run** from opening `/code/` to pressing Run needs no scrolling.
- **Missed drags:** a learner adds the five blocks of the square program by tapping, with no mis-drops (after Slice 2).
- **Run is always visible** while editing.
- **Every control from today's page** is found within two taps.
- **Sending to a micro:bit** works through the four steps (after Slice 2).
- **Offline:** after one visit, the editor opens and runs in flight mode.
- **Lighthouse 90+** stays green, with no layout shift when the editor loads.

## 11. Threat notes

No new data, accounts, uploads or messaging. Program names and programs stay on the device as today; Build together and micro:bit sending keep their existing rules.

## Version history

| Version | Date | Change |
|---|---|---|
| 1.2 | 2026-12-29 | Slice 2 built (CE-R2). As built: **tap to add** puts a tapped drawer block after the block with the gold ring: at the end of a hat's blocks, inside an empty loop or `if` (after it when it already holds blocks, so a learner can tap their way out of a loop), straight after any other block, or a value block into the ring block's first free slot; with no ring, at the end of the top stack (never a loose block); the ring is the editor's own (Blockly's selection follows the keyboard focus into the drawer) and a tap on the empty workspace lets it go; each tap is one step for Undo; blocks on phones at scale 0.95 (48 px blocks become 45.6 px); the **long press** (0.5 s, before Blockly's own 0.75 s menu, which right-click keeps) opens Duplicate, Delete, Move up, Move down, greyed where the block can't move. The **send sheet** opens from the toolbar, More and On my micro:bit, for the micro:bit by WebUSB and the Pico or ESP32 by serial: step 1 builds the program (a mistake shows before the browser's list) and loads the USB code, step 2's Connect opens the browser's list, step 3 shows the progress bar, step 4 Done; errors by the USB library's codes in plain words, with Download .hex (or main.py) instead. The **mission strip** shows the Nugget's goal (fetched from `/code/nugget-goals.json`, kept offline, so the first visit doesn't carry every Nugget's words), else the robot world's challenge, else the program's name; a long goal is two lines, a tap shows it all; a challenge from The Build's `#world=` link gets a Reaches the goal pill and is not saved with the learner's program. Lesson links now carry `&from=<lesson>` straight after the program, so the editor knows a lesson opened it. **Bona's tip** shows when a run stops on an error, a typed program can't start, or the robot misses the goal, above Run or above the robot world panel, with ✕. The **lesson filter** shows the categories and blocks of the lesson's starter program (shadows left out) and a Show all blocks chip; the drawer's Show all does the same. New token gold wash `#FFF6D6` (brand v1.34). `/code/` first visit: 322.7 KB over 30 files before, 328.5 KB over 30 after (gzip, service worker blocked); the CI budget's count 417.5 → 423.4 KB of 450 |
| 1.1 | 2026-12-29 | Slice 1 built (CE-R1, #964). As built: the robot world panel and the Build together panel are not modal (no dim; the top of the program stays usable above them), More and the block drawer are; a link that names a robot world or a Try it machine (lessons, Nuggets, missions) opens the robot world panel, so the simulator loads then; adding a second micro:bit loads it too; the block drawer is Blockly's own flyout drawn full width under the drawer's title bar (search, Show all, ✕), so blocks still drag in until tap to add (Slice 2); Help bubbles show over the page and a guide step opens the sheet its control is in; the electronics lab's code panel gets the same layout without Back; nine Lucide icons added to the icon map (brand v1.33). `/code/` first visit: 361 KB over 57 files before, 322 KB over 30 after (gzip, service worker blocked); the CI budget's count, which follows every dynamic import, 409 → 417 KB |
| 1.0 | 2026-12-29 | From RaF Marketing's spec (project doc `claude/code-editor-redesign_v1.0.md`): phone and laptop layout, tap to add, sheets, send steps, data limits, order of work; block colours waiting on the owner; Slice 1 approved to build now |
