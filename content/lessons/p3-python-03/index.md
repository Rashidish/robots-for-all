---
id: p3-python-03
title: A race timer in Python
phase: 3
grades: [7, 8, 9]
mechanism: timing
history: "Electronic timing with photo-finish cameras was first used at the 1932 Los Angeles Olympics."
home_question: "How did the finish micro:bit know when the race started?"
electronics: [microcontroller, radio-bluetooth, timing-gate]
interests: [games]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 4 Build - a whole project in Python from a plan (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - plan, write, test and improve a program for a real problem (to confirm)
duration_minutes: 90
cost_estimate_zar: 5
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: kitchen foil (a strip 30 cm long), qty: 1, part: kitchen-foil }
  - { item: crocodile leads, qty: 4, part: crocodile-lead, substitute: insulated wire twisted round the micro:bit's ring pins }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Plan and write a two-micro:bit timer in Python
  - Use `running_time()` to measure how long something takes
  - Keep the best time in a variable and show it
concepts: [running_time, milliseconds, variable, radio, best time, test]
safety:
  adult_help: false
  notes:
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can use running_time() to measure a time in milliseconds
  - I can turn milliseconds into seconds
  - I can keep the best time and show it when asked
  - I can test the timer and say how accurate it is
prerequisites: [p3-python-02, p2-timer-01]
next: p3-python-04
templates: []
starter_program: race-timer
program_checks: [{ check: runs }]
hardware: microbit
track: python
stage: 4
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

**The problem**: time a robot (or a runner) from the start line to the finish line. The start micro:bit is at the start; the finish micro:bit is at the finish.

Plan on paper first:

- `running_time()` gives the milliseconds since the micro:bit started. How can two readings of it give the race time?
- The start micro:bit sends "go" by radio. What should the finish micro:bit do when "go" arrives?
- How do you turn 4250 milliseconds into seconds?

## Run

Write both programs from your plan:

1. **Start** micro:bit: in a loop, when button A is pressed (or `pin0.is_touched()` with a foil gate), send "go" and show an arrow.
2. **Finish** micro:bit: when "go" arrives, keep `start = running_time()`.
3. **Finish** micro:bit: when button B is pressed (or its foil gate is touched), work out `time = running_time() - start` and show the time in seconds with `display.scroll`.

Tap **Run**, press A on the start micro:bit, wait, then press B on the finish micro:bit. Look at the **Checks**.

## Investigate

1. Press B on the finish micro:bit before any "go". What happens, and how can you stop it?
2. Time the same thing five times. How different are the times?
3. Show the time with one figure after the point: `round(time / 1000, 1)`.

## Modify

1. Keep the **best** (smallest) time in a variable and show it when A is pressed on the finish micro:bit.
2. Count the races and show how many have been run.

## Make

Make the foil gates from *Race timer* and time your robot from Box and back. Run five races, write down the times and the best time, and say how you could make the timer more accurate.

## Try at home

1. Use a phone's stopwatch to time someone walking across a room, five times.
2. Write down the times. Are they all the same?
3. Who pressed the stopwatch, and could they be slow to press it?
4. Talk about it: an automatic gate does not have slow fingers, so it is fairer.

## Teacher notes

- **Timing**: 20 min plan, 40 min write and test, 30 min gates and races.
- **Stage 4 (Build)**: two empty files. The buttons stand in for the foil gates on screen; with real micro:bits learners can use `pin0.is_touched()` as in *Race timer*.
- **Accuracy**: the radio message takes a few milliseconds, so times are accurate to about a hundredth of a second, much better than a finger on a stopwatch.
- **What a working program needs** (no full answer here, so learners do the writing; the helper will not write it either): the start micro:bit sends "go"; the finish micro:bit keeps `start = running_time()` when "go" arrives, and on its gate works out `running_time() - start`, sets `start` back to 0 so a second press does nothing, and shows `round(time / 1000, 1)`. The *Race timer* starter (blocks) is the teacher's answer key.
