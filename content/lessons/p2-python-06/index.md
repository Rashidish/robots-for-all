---
id: p2-python-06
title: A dice in Python
phase: 2
grades: [7, 8, 9]
mechanism: random-numbers
history: "Dice about 5,000 years old were found at Shahr-e Sukhteh in Iran. They had the same six faces as ours."
home_question: "How did your program choose a number, and was every number as likely?"
electronics: [microcontroller, button]
interests: [games]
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
  - Use `random.randint` to choose a number
  - Explain the difference between `display.scroll` and `display.show`
  - Change a working program so it passes a check
concepts: [random, import, module, randint, scroll, show]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can explain what random.randint(1, 6) gives back
  - I can explain why the program needs import random
  - I can make the dice show its number without scrolling
  - I can change the dice to have a different number of sides
prerequisites: [p2-python-05]
next: p2-python-07
templates: []
starter_program: dice
track: python
stage: 2
program_checks: [{ check: runs }, { check: number, min: 1, max: 6 }]
hardware: microbit
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A dice needs a **random** number: one the program cannot know before. Python has a module called `random` for that.

Read the program. Talk with a partner:

- Find `import random`. What would happen without it?
- `random.randint(1, 6)` gives back a whole number. Which numbers can it give?
- What will you see when you press A?

## Run

1. Tap **Run**, then press **A** a few times.
2. Look at the **Checks** under the simulator. Which one is ticked? Which one is not yet?

## Investigate

1. The number moves across the display. Which line makes it move? (Hint: `scroll`.)
2. `display.show(roll)` shows a number without moving. Change the line to use it and press A again. What happens to the second check?
3. Change `roll` to `dice` everywhere it appears. Which lines did you change? What happens if you miss one?
4. Do you get each number as often as the others? Press A 30 times and count.

## Modify

1. Make a dice with 9 sides.
2. Make button B roll two dice, one after the other, with a short `sleep` between them.
3. Show a sad face if you roll a 1.

## Make

Make a **"who goes first" picker** for a group of 2 to 6 people: press A to choose a number, and show it without scrolling so everyone can read it. Make sure both checks tick.

## Try at home

1. Find a dice, or write 1 to 6 on six pieces of paper and put them in a cup.
2. Take turns to roll (or pick) ten times and write down each number.
3. Which number came most? Is that the dice's fault or luck?
4. Talk about it: a program can choose randomly too, with random.randint.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min share.
- **Stage 2 (Edit)**: the editor opens in typed Python made from the starter blocks. The Blocks tab stays as a picture of where the program started; it does not change as learners type. The code keyboard bar, Finish the word and the friendly error messages help on a phone.
- **The checks**: the number check ticks only when the display shows a digit standing still (for about a third of a second), so `display.show` passes it and `display.scroll` does not. This makes the difference between the two easy to see.
- **Randomness**: on the on-screen micro:bit and on a real one, `random.randint(1, 6)` includes both 1 and 6.
