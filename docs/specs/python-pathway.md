# Spec: Python pathway (from blocks to typed code)

> **Version:** 0.13 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-02: MicroPython only, no Pyodide; other defaults as recommended)
> Depends on: M3 code editor (Python view, "Edit as Python", MicroPython generator; `docs/specs/M3-code.md`), the on-screen micro:bit running real MicroPython (ADR-0006), M4 simulator and robot profiles (ADR-0008), lessons format, badges and certificates, the AI helper, CLAUDE.md §2 and §5.

---

## 1. Purpose

Learners who are comfortable with blocks need a clear path to **typed code**, the language used in high school, university and industry. Python is the best first text language: readable, free, and already what our blocks generate (MicroPython for the micro:bit).

**Curriculum note:** the gazetted CAPS Coding and Robotics for Grades R–9 is **block-based; it has no Python strand** (`docs/caps-senior-codes.md`). So the Python pathway is **enrichment**: for Grade 7–9 learners who are ready, clubs, Grades 10–12 learners, homeschoolers and adult beginners. It never replaces the CAPS lessons, and CAPS lessons never require it.

## 2. Recommended defaults (owner can change)

1. **MicroPython first, no new runtime.** The whole pathway runs on the on-screen micro:bit and robot simulator we already have (real MicroPython in the browser) and on real micro:bits. **Pyodide is not loaded** (about 6–10 MB, too heavy for cheap phones and data); a later "Python on its own" track can add it if learners need desktop Python.
2. **Four stages,** each a short course of PRIMM lessons:
   1. **Read:** blocks with the Python view side by side; predict what a line does; change numbers in Python and see the robot change.
   2. **Edit:** start from a working program and change it in Python ("Edit as Python"), with the blocks kept as a reference.
   3. **Write:** write small programs from an empty file, with hints and starter lines.
   4. **Build:** projects (line follower, radio messenger, race timer, rhino tracker collar) written in Python only.
3. **Phone-friendly typing:** a code keyboard bar above the phone keyboard (`:` `(` `)` `=` `"` `#` Tab, indent and un-indent, common words like `while True:`, `if`, `sleep(`), autocomplete for the `microbit` module and our robot calls, and readable errors.
4. **Friendly errors:** Python error messages are explained in plain words with the line highlighted ("You opened a bracket on line 4 and didn't close it"), translated through i18n; the AI helper can explain further for adults and, with parent consent, for children.
5. **Certificate:** a *Python with micro:bit* certificate after stage 4 (through the certificate service).

## 3. User journey

A Grade 8 learner who finished the Phase 2 lessons sees "Ready for typed code? Try the Python pathway". In stage 1 they open a lesson with blocks and Python side by side, predict what `display.scroll("Hi")` will do, run it, and change the text in Python. In stage 2 they get a working line follower, turn on Edit as Python and change the speed and the turn rule. In stage 3 they write a dice program from an empty file using the code keyboard. In stage 4 they write the rhino tracker collar in Python, flash it to a real micro:bit and earn the certificate.

## 4. Requirements

| ID | Requirement |
|---|---|
| PY-1 | Lesson format: `track: python` and `stage: 1–4` in front matter; Python lessons follow PRIMM; starter programs can be Python-only (`.rfa.json` with `mode: python`). |
| PY-2 | Editor: side-by-side blocks and Python (read-only) for stage 1; Edit as Python with the blocks kept visible as a picture of the starting program for stage 2; Python-only mode for stages 3–4. |
| PY-3 | **Code keyboard bar** on phones; indent and un-indent; autocomplete for `microbit` and robot calls; line numbers; pinch to zoom; works at 360 px. |
| PY-4 | **Checks before running:** syntax check in the browser before sending to the simulator or flashing; friendly error messages for the 20 most common beginner errors (indentation, missing colon, unclosed bracket, misspelt name, wrong case, `=` vs `==`, missing `while True:` loop...), translated. |
| PY-5 | **Tests in lessons:** a lesson can define checks the program must pass in the simulator (e.g. "the robot reaches the flag", "the display shows a number 1–6"), shown as ticks. |
| PY-6 | Robot calls the same as blocks (ADR-0008 robot profiles), so a Python program runs on the on-screen robot and a real one. |
| PY-7 | Progress, badges per stage and the certificate after stage 4; teachers see the track in class progress. |
| PY-8 | Content: 16 lessons (4 per stage), `in_review`, AI-drafted allowed with the normal review and build test. |
| PY-9 | Offline: lessons, editor, simulator and checks work offline after first load; no new download beyond the code keyboard (under 15 KB). |
| PY-10 | The AI helper explains an error or a line when asked (adults; children with parent consent), never writes the whole program for a learner in stages 3–4 (prompt rule). |

## 5. Technical notes

- No new dependencies: the editor's text mode and the on-screen MicroPython are already there (M3). The code keyboard, error explainer and lesson checks are small modules in `apps/web` and `packages/sim`.
- Friendly errors: a table mapping MicroPython error types and patterns to explanation keys in `content/i18n`.

## 6. Accessibility, safety, cost

- Screen readers read code line by line; high-contrast code colours; font size control.
- No new data collected; no new cost (no server runtime).

## 7. AI opportunities

- Explain this error / this line (helper), with the no-full-solutions rule for stages 3–4.
- Draft Python lessons and checks in the back office (reviewed like all lessons).

## 8. Risks

| Risk | Mitigation |
|---|---|
| Typing code on a phone is slow | Code keyboard bar, autocomplete, short programs, printable code cards |
| Learners copy answers from AI | Helper won't write full solutions in stages 3–4; checks reward working code, not copied text |
| Expectation of desktop Python | Clear naming (*Python with micro:bit*); Pyodide track later if demand is real |

## 9. Work plan

1. **PY-a:** lesson format (`track`, `stage`, Python starter programs), editor modes per stage, code keyboard bar, autocomplete. Built in two parts: **PY-a1** the format and the editor modes, and **PY-a2** the code keyboard bar, autocomplete and line numbers.
   - *As built (PY-a1):* `track: python` and `stage: 1–4` in front matter (only Python lessons have a stage; they are phase 2 or 3 and open a starter program). A Python-only starter program is the existing program file with its `python` set (the editor's typed-Python mode), so no new `mode` field. The lesson's editor link carries `&stage=N`; the program keeps its stage in My programs. Stage 1 shows the blocks above and the read-only Python below, without Edit as Python; stage 2 opens in typed Python made from the starter blocks, with the Blocks tab kept as a picture (no Back to blocks); stages 3 and 4 hide the Blocks tab.
2. **PY-b:** syntax check before running, friendly error messages (20 errors, i18n), lesson checks in the simulator. Built in two parts: **PY-b1** the checks and messages, and **PY-b2** the lesson checks.
   - *As built (PY-b1):* `apps/web/src/code/pyerrors.ts` scans the text (no Python runs in the page): quotes, brackets, colons, indents (and tabs mixed with spaces), `=` in a condition, `else if`, wrong capitals, names one or two letters from a known one (micro:bit names, our modules, the program's own), missing imports and calls without brackets. The editor shows the first one under the code when typing pauses; Run, Send and Download stop with it. Names it cannot place are left for the micro:bit; its traceback is turned into the same kind of message on the line it gives. Reading a sensor without a loop gives a tip but still runs. Every program the blocks write passes (tested on the samples and every lesson starter).
   - *As built (PY-b2):* a lesson lists `program_checks` (at most five): `{ check: runs }` (3 s on screen without an error, the submissions run check), `{ check: goal }` (the robot finishes the lesson's world challenge; needs `world`) and `{ check: number, min, max }` (the display shows a digit from min to max). They need a `starter_program`: the lesson's editor link carries them (`&checks=runs.goal.number-1-6`), so the editor needs no lesson data and works offline, and the program keeps them in My programs. The editor lists them under the simulator with ✓ or ○ (and "passed" / "not yet" for screen readers); each Run starts the ticks again, and "All checks passed!" is announced. The display is read from the on-screen micro:bit's page (same origin), and a digit is recognised from the micro:bit's own font, read from the simulator. Checks are words from `content/i18n`, not lesson words, so nothing new to translate per lesson. First used on *Follow the line* (runs and goal). A picture counts only once it stands still for four looks in a row (at least 0.3 s), so a scrolling number never passes a number check (PY-c2).
3. **PY-c:** 16 lessons (`in_review`), badges per stage, certificate, class progress, helper rule. Built in five parts: PY-c1 to PY-c4 the lessons of each stage (ids `p2-python-01` to `-12` for stages 1–3, `p3-python-01` to `-04` for Build), PY-c5 the badges, certificate, class progress and helper rule.
   - *As built (PY-c1):* four Read lessons for Grades 7–9: Hello Python (scroll, show, `while True:`), Buttons and if (`if`, `else`, True and False), Variables (`=`, `+=`, `=` against `==`), Robot moves (`import rfa_robot`, `for _ in range(4):`, robot calls not pins). Each opens its blocks starter with the Python below (stage 1) and has a run check; the robot lesson opens on the art floor. AI-drafted, `in_review`, waiting for review and a build test like every lesson.

## 10. Acceptance criteria

- A stage 3 learner writes and runs a program on a 360 px phone using the code keyboard; a missing colon shows the friendly message on the right line.
- The same Python program drives the on-screen robot and a real micro:bit robot.
- No Pyodide or other new runtime is downloaded.
- The helper explains an error but refuses to write a full stage 4 solution.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.6 | 2026-12-08 | PY-c split into five parts (lessons per stage, then badges, certificate, class progress and helper rule); stage 1 lessons drafted (PY-c1) |
| 0.7 | 2026-12-08 | Stage 2 lessons drafted (PY-c2); a number check needs the picture to stand still |
| 0.8 | 2026-12-08 | Stage 3 lessons drafted (PY-c3): each starter is a near-empty Python file (`python` in the program file, no blocks) with numbered `# 1` hints that the lesson text explains, so the hints are translated with the lesson |
| 0.9 | 2026-12-08 | Stage 4 lessons drafted (PY-c4): empty files with the imports (two micro:bits for the radio projects), the problem and a plan in the lesson. Code blocks in lessons are plain (no syntax highlighting: it writes inline styles our CSP blocks) |
| 0.10 | 2026-12-08 | Stage badges (PY-c5a): rule kind `python_stage`, earned when every live lesson of the stage is done; four draft badges |
| 0.11 | 2026-12-08 | The *Python with micro:bit* certificate (PY-c5b) is a badge, `python-with-microbit` (rule kind `python_track`), printed by the certificate service like every badge certificate |
| 0.12 | 2026-12-08 | PY-c5c: *Python pathway* in class progress; the helper's no-full-solutions rule for stages 3–4 sits in the lesson context it is given (so every prompt version has it), tested in the safety set (s60, s61); stage 4 teacher notes give a checklist, not a full answer, because lesson pages are public |
| 0.13 | 2026-12-24 | Modules MOD-g4y: the Write and Build stages (3 and 4) are a sub-switch of the Python pathway module (`python.write_build`, site switch `python_write_build`, on; migration 0434), read for the platform; off, a stage 3 or 4 lesson's page says so in place of its Open in the editor link; its words and saved programs stay |
| 0.5 | 2026-12-08 | PY-b2 built: `program_checks` in lesson front matter (runs, goal, number min–max), carried in the editor link and ticked under the simulator; as-built notes |
| 0.4 | 2026-12-08 | PY-b split into PY-b1 (checks before running and friendly errors, built) and PY-b2 (lesson checks in the simulator); as-built notes for PY-b1 |
| 0.3 | 2026-12-08 | PY-a2 built: a keyboard bar under the typed Python (indent, un-indent, `:` `()` `=` `""` `#` `[]`, `while True:`, `if :`, `sleep()`), "Finish the word" for `microbit` and robot names from two letters, line numbers, and A− / A+ buttons to zoom the code (buttons rather than pinch, so the page zoom keeps working and one finger is enough); a few KB of script |
| 0.2 | 2026-12-08 | PY-a split into PY-a1 (format and editor modes, built) and PY-a2 (code keyboard bar, autocomplete, line numbers); as-built notes |
| 0.1 | 2026-12-02 | First draft with recommended defaults |
| 0.1 | 2026-12-02 | Owner approved: MicroPython only (status line updated; no other change) |
