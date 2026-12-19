---
id: p2-python-10
title: Write a score keeper
phase: 2
grades: [7, 8, 9]
mechanism: variables
history: "The Ishango bone, found in the Congo and about 20,000 years old, has notches that may be tally marks for counting."
home_question: "What did your program remember, and which button changed it?"
electronics: [microcontroller, button, led]
interests: [games]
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
  - Write a program that remembers a number in a variable
  - Use `if` and buttons to change the variable
  - Stop a number going below 0 or above 9
concepts: [variable, score, if, button, limit]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can make a variable and change it with += and -=
  - I can use button_a.was_pressed() in an if
  - I can stop the score going below 0
  - I can find and fix a mistake from the error message
prerequisites: [p2-python-09]
next: p2-python-11
templates: []
starter_program: score-keeper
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

A score keeper for a game: A adds a point, B takes one away, and the display always shows the score.

Talk with a partner before you type:

- The score must be remembered between button presses. Where in the program should `score = 0` go: inside the loop or before it? Why?
- What should happen if B is pressed when the score is 0?

## Run

Write the program one hint at a time, and run it after each one.

1. At `# 1`, before the loop: make the variable `score = 0`.
2. At `# 2`, inside the loop: `if button_a.was_pressed():` and, indented under it, `score += 1`.
3. At `# 3`, inside the loop: `display.show(score)`.

Tap **Run** and press A a few times. Look at the **Checks** under the simulator.

## Investigate

1. Move `score = 0` inside the loop. What happens when you press A? Why?
2. Press A ten times. What does the display show after 9?
3. Write `if button_a.was_pressed()` without the `()`. What does the message under the code say?

## Modify

1. Make B take a point away (`score -= 1`).
2. Stop the score going below 0: only take a point away `if score > 0`.
3. Stop the score going above 9.

## Make

Make a **two-team score keeper**: A adds a point for team A, B for team B, and pressing both shows who is winning with an arrow (`Image.ARROW_W` or `Image.ARROW_E`). Keep both checks ticking.

## Try at home

1. Play a short game together (noughts and crosses, or a card game).
2. Keep score with tally marks on paper: four lines and a fifth across them.
3. How is the paper like the program's variable? What do you "add" when someone wins?
4. Talk about it: a variable is a place to keep a number that changes.

## Teacher notes

- **Timing**: 10 min predict, 20 min write and run, 15 min investigate and modify.
- **Stage 3 (Write)**: the editor opens in typed Python with a loop already there, so learners write only the lines that matter. The steps under Run say what goes at each numbered hint.
- **The checks**: the number check ticks once the score shows a digit standing still.
- **Two-digit scores**: `display.show(10)` shows the digits one after the other; that is why this lesson keeps the score from 0 to 9.
- **Answer**: `score = 0` before the loop; inside it `if button_a.was_pressed():` / `score += 1`, `if button_b.was_pressed() and score > 0:` / `score -= 1`, then `display.show(score)`.
