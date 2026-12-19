---
id: p2-python-05
title: Edit a night light in Python
phase: 2
grades: [7, 8, 9]
mechanism: light-sensor
history: "Gas street lamps in London were lit by hand each evening from the 1800s; light sensors switch street lights on today."
home_question: "Which number did you change to make the night light come on sooner?"
electronics: [microcontroller, light-sensor, led]
interests: [home]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 2 Edit - changing a working program in typed Python (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Change numbers and pictures in typed Python and run the result
  - Add an `elif` to make a choice with three answers
  - Fix a mistake using the editor's friendly error message
concepts: [typed code, elif, threshold, sensor, edit]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can change the light level the night light switches on at, in Python
  - I can add an elif with its own picture
  - I can fix a missing colon or a wrong indent from the error message
  - I can explain what display.read_light_level() gives back
prerequisites: [p2-python-04, p2-light-01]
next: p2-python-06
templates: []
starter_program: night-light
track: python
stage: 2
program_checks: [{ check: runs }]
hardware: microbit
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

From now on you **type** the Python. The program starts as the night light you made with blocks; the Blocks tab only shows where it started.

Read the program. Talk with a partner:

- `display.read_light_level()` gives a number from 0 (dark) to 255 (bright). When does the square show?
- What will happen if you change `50` to `150`?
- Why are there two `sleep` lines at the end of the loop?

## Run

1. Tap **Run**. Open **Sensors** under the on-screen micro:bit and drag the light level up and down.
2. At what level does the square come on? Was your prediction right?

## Investigate

1. Change `50` to `150` and run again. What changed?
2. Delete the colon `:` after `else` and wait a moment. Read the message under the code. Which line does it point to? Put the colon back.
3. Move `display.clear()` to the start of its line (no spaces) and read the message. Use **Indent** on the keyboard bar to fix it.
4. What does `<` mean? What would `>` do instead?

## Modify

1. Show a different picture when it is dark, for example `Image.HEART`.
2. Add a middle level: after the `if`, add an `elif` that shows `Image.SQUARE_SMALL` when the light is below 120. Where must the `elif` go, and how far in?
3. Make the loop check less often: which `sleep` would you change?

## Make

Make a **sunrise alarm**: the display stays clear while it is dark and shows a sun picture (`Image.HAPPY` works) when it gets bright. Add one more level of your own. Type it all in Python and use the error messages if something goes wrong.

## Try at home

1. Stand by a light switch. Your child is the "night light program".
2. Agree the rule: "If it is dark, say 'on'. Else, say 'off'."
3. Switch the light off and on. Your child answers each time.
4. Add a middle rule: "elif it is a bit dark, say 'dim'". Try it with the curtains.
5. Talk about it: a sensor gives a number and the program compares it with a level.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min share.
- **Stage 2 (Edit)**: the editor opens in typed Python made from the starter blocks. The Blocks tab stays as a picture of where the program started; it does not change as learners type. The code keyboard bar, Finish the word and the friendly error messages help on a phone.
- **Breaking on purpose**: Investigate 2 and 3 make the common mistakes on purpose so learners meet the friendly messages before they need them.
- **No hardware?** The on-screen micro:bit has a light level slider under **Sensors**.
