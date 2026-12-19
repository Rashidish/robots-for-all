---
id: p2-python-09
title: Write a countdown
phase: 2
grades: [7, 8, 9]
mechanism: loops
history: "The rocket countdown first appeared in the 1929 German film Woman in the Moon, before real rockets used one."
home_question: "Which line of your program made the numbers go down, not up?"
electronics: [microcontroller, led]
interests: [space]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 3 Write - writing small programs from a near-empty file with hints (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Write a program from a near-empty file, one numbered hint at a time
  - Use a `for` loop with `range` to count down
  - Use `display.show` and `sleep` to show each number for a second
concepts: [for, range, loop, countdown, sleep]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can write a for loop that counts down from 9 to 0
  - I can explain what each of the three numbers in range(9, -1, -1) does
  - I can find and fix a mistake from the error message
prerequisites: [p2-python-08]
next: p2-python-10
templates: []
starter_program: countdown
program_checks: [{ check: runs }, { check: number, min: 0, max: 9 }]
hardware: microbit
track: python
stage: 3
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

This is stage 3 (Write): the editor opens with an almost empty file. You write the program yourself. The lines `# 1`, `# 2` and `# 3` mark where each part goes.

Before you type, talk with a partner:

- `range(9, -1, -1)` gives the numbers 9, 8, 7 ... 0. Why does it stop at 0 and not at -1?
- What will you see if you forget `sleep`?

## Run

Write the program one hint at a time, and run it after each one.

1. At `# 1`: start a loop that counts down: `for n in range(9, -1, -1):`
2. At `# 2`, indented inside the loop: show the number with `display.show(n)`, then wait a second with `sleep(1000)`.
3. At `# 3`, not indented: show `Image.HAPPY` when the countdown ends.

Tap **Run**. Look at the **Checks** under the simulator: both should tick.

## Investigate

1. Take out the indent before `sleep(1000)`. What happens, and why?
2. Change `range(9, -1, -1)` to `range(10)`. What does the display show now?
3. Leave out the `:` at the end of the `for` line. What does the message under the code say, and which line does it point at?

## Modify

1. Make the countdown twice as fast.
2. Count down from 5 only.
3. Make the micro:bit show an arrow (`Image.ARROW_N`) for a second before the countdown starts.

## Make

Make a **lift-off countdown**: press A to start it, count down from 9, then show a rocket going up the display (one picture after another). Keep both checks ticking.

## Try at home

1. Count down from 10 to 0 together, clapping once on each number.
2. Now count down in twos: 10, 8, 6 ... 0.
3. What would you change in the program to count in twos? (Hint: the last number in range.)
4. Talk about it: where else do people count down? (Rockets, races, New Year.)

## Teacher notes

- **Timing**: 10 min predict, 20 min write and run, 15 min investigate and modify.
- **Stage 3 (Write)**: the editor opens in typed Python with no blocks to fall back to. The numbered hints are only comments; the steps under Run say what goes at each one, so the hints can be read in the learner's language. The code keyboard bar, Finish the word and the friendly error messages help on a phone.
- **The checks**: the number check ticks when a digit stands still on the display, so a learner who uses `display.scroll` sees it stay "not yet". Ask them why.
- **Answer**: `for n in range(9, -1, -1):` / `display.show(n)` / `sleep(1000)`, then `display.show(Image.HAPPY)`.
