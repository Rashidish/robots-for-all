---
id: p2-steps-01
title: A step counter that learns
phase: 2
grades: [4, 5, 6, 7, 8, 9]
mechanism: ai
history: "In 1965, a Japanese pedometer called the manpo-kei, meaning 10,000 steps meter, started the idea of walking 10,000 steps a day."
home_question: "How many steps did your step counter count, and was it right?"
ai: [movement, testing-and-how-sure]
electronics: [microcontroller]
interests: [games]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: Microcontrollers - input, process and output; variables and counting (2021 draft, to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone or tablet with the Robots For All AI Lab, qty: 1 }
  - { item: BBC micro:bit and USB cable, qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor (shake it with the mouse) }
  - { item: 2 × AA battery pack for the micro:bit, qty: 1, part: battery-holder-insulated, substitute: keep the USB cable plugged in and walk next to the computer }
  - { item: elastic band or sock to hold the micro:bit on an ankle, qty: 1 }
outcomes:
  - Train an AI to tell walking from standing still
  - Count steps in a variable when the AI sees a step
  - Test the step counter against counting by hand
concepts: [variable, counting, training, testing, error]
safety:
  adult_help: false
  notes:
    - Walk, don't run, with a micro:bit on your ankle, and clear the floor of bags first
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
assessment:
  - I can train an AI to tell walking from standing
  - I can count with a variable when the AI sees a step
  - I can compare my step counter with counting by hand
  - I can say why my step counter is sometimes wrong
evidence:
  notes: required
  answer_sheet: optional
prerequisites: [p2-moves-01]
next: p2-gesture-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A step counter on a phone or watch uses an accelerometer and a small AI to tell a step from a bump. You will build one with a micro:bit on your ankle.

Predict: if you walk 20 steps, will your step counter say exactly 20? More? Fewer? Why?

## Run

1. Open **AI Lab → Teach it moves** ([/ai/move/](/ai/move/)) on the phone. Make two groups: *step* and *still*.
2. Hold the phone at your ankle (or in a sock) and give five examples of each: one step forward, then standing still.
3. Train it and test it: does it tell a step from standing?
4. Tap **Use it in code**. In the editor, make a variable *steps*. **When the AI sees** *step*: change *steps* by 1 and show *steps*.

## Investigate

1. Download the program to a micro:bit, fix the micro:bit to your ankle, and walk 20 steps while a partner counts.
2. Write both numbers. How far off was the step counter? This is its **error**.
3. Does it count two steps for one big step? None for tiny steps? Why?
4. What happens when you jump or stamp? Is that a step?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| More examples of small steps and big steps | | |
| *AI sure enough at* 80 % | | |
| Button A sets *steps* back to 0 | | |
| Walk 50 steps and work out the error out of 100 | | |

## Make

Make your step counter better, then hold a class test: everyone walks the same 30 steps. Whose counter is closest? Write what you changed and how much the error went down.

## Try at home

Ask someone at home to count their steps from the front door to the kitchen while you count too. Do you get the same number? Talk about why counting steps is harder for a computer than it sounds.

## Teacher notes

- The micro:bit runs the movement AI by itself, so the phone is only needed for training.
- Fixing the micro:bit: a sock pulled over the ankle or an elastic band over the battery pack works; the strap from the parts catalogue comes later (AI-27).
- Link the error to Mathematics: out of 20, out of 100, and as a percentage.
