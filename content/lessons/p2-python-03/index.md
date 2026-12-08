---
id: p2-python-03
title: Variables in Python
phase: 2
grades: [7, 8, 9]
mechanism: variables
history: "In 1843 Ada Lovelace wrote a program for a machine that was never built. It used values that changed as it ran."
home_question: "What is a variable, and what did the count variable remember?"
electronics: [microcontroller, button]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 1 Read - reading Python made from blocks (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Read how Python makes a variable and changes it (`count = 0`, `count += 1`)
  - Explain the difference between `=` (give a value) and `==` (compare)
  - Trace the value of a variable as buttons are pressed
concepts: [variable, value, assignment, +=, number]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can find where the program makes a variable and gives it a value
  - I can explain what count += 1 does
  - I can say what the display will show after three presses of A
  - I can explain the difference between = and ==
prerequisites: [p2-python-02]
next: p2-python-04
templates: []
starter_program: counting
track: python
stage: 1
program_checks: [{ check: runs }]
hardware: microbit
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A **variable** is a name for a value the program remembers, like a labelled box. In Python you make one with `=`: `count = 0` puts 0 in the box called `count`.

Open the starter program and read the Python. Talk with a partner:

- What is in `count` when the program starts?
- What does `count += 1` do to it?
- What will the display show after you press A three times, then B once?

## Run

1. Tap **Run**. Press **A** three times, then **B**.
2. Were you right? Check the tick under the simulator.

## Investigate

1. Find every line that changes `count`. How many are there?
2. `count += 1` is short for `count = count + 1`. Read that out loud. Why is it not a maths mistake?
3. Find `_number(` in the Python. The blocks added a small helper at the top of the program. What does its comment say it is for?
4. In Python, `=` gives a value and `==` asks "are these the same?". Where would you need `==`?

## Modify

1. Make A count up in 2s. Which Python line changes, and how?
2. Make B count down by 1 instead of starting again.
3. Add an `if` (using the **compare** block) so the display shows a heart when `count` reaches 10. Find the `==` in the Python.

## Make

Make a **people counter** for the classroom door: A adds one person coming in, B takes one away going out, and the display never shows less than 0. Plan it as Python lines on paper first, then build it with blocks and compare.

## Try at home

1. Put a cup on the table: it is the variable "score".
2. Your child gives commands: "score = 0" (empty the cup), "score += 1" (add one bean), "score += 2".
3. You do each command, then say what is in the cup.
4. Swap roles.
5. Talk about it: a variable is a box that remembers a value while the program runs.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min share.
- **= and ==**: the most common beginner mix-up in Python. The editor's checks (python-pathway PY-4) explain it if learners write `if count = 10:` later.
- **The `_number` helper**: our blocks add it so 4.0 shows as 4, like the blocks do. Learners can ignore it, but it is a good first look at `def` (making your own function).
- **No hardware?** Everything works on the on-screen micro:bit.
