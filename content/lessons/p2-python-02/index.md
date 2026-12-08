---
id: p2-python-02
title: Buttons and if in Python
phase: 2
grades: [7, 8, 9]
mechanism: buttons
history: "The word 'if' was used in one of the first programming languages, FORTRAN, in 1957."
home_question: "What does the micro:bit check before it shows a happy face?"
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
  - Read an `if`, `else` and a nested `if` in Python
  - Explain what `button_a.is_pressed()` gives back (True or False)
  - Predict which lines run for each button
concepts: [if, else, condition, "True", "False", indent]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can read an if and else in Python and say which lines run
  - I can explain what button_a.is_pressed() gives back
  - I can predict what the display shows for each button
  - I can explain why some lines are moved in further than others
prerequisites: [p2-python-01, p2-button-01]
next: p2-python-03
templates: []
starter_program: buttons-and-if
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

A program makes choices with **if**. The micro:bit checks a **condition**: something that is either `True` or `False`.

Open the starter program and read the Python below the blocks. Talk with a partner:

- `button_a.is_pressed()` asks a question. What are the only two answers?
- What will the display show when you press A? When you press B? When you press nothing?
- Which line runs when both A and B are pressed? Why that one?

## Run

1. Tap **Run**. Press **A**, then **B**, then nothing, then both together.
2. Were your predictions right? Check the tick under the simulator.

## Investigate

1. Find the `if`, the `else` and the second `if`. Count the spaces at the start of each line. What do the extra spaces mean?
2. Why does the program have `sleep(50)` at the end of the loop? What might happen without it on a real micro:bit?
3. Python writes `else:` and then `if` on the next line, moved in. Some programs write `elif` instead. What do you think `elif` is short for?
4. Swap the two pictures in the blocks. Which Python lines change?

## Modify

1. Make button B show an arrow instead of a sad face.
2. Make the display show a heart when nothing is pressed.
3. Use the **logic** block to show a surprise only when A **and** B are pressed together. What does `and` look like in Python?

## Make

Make a **yes / no answer machine**: A means yes, B means no, and both means "I don't know". Write down the Python you expect before you build the blocks, then compare.

## Try at home

1. Play "If, else": your child says a rule like "If I touch my nose, clap. Else, stay still."
2. You follow the rule while they touch or don't touch their nose.
3. Add a second rule inside the "else".
4. Swap roles.
5. Talk about it: a program checks a question and chooses what to do.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min share.
- **Stage 1 (Read)**: learners change the blocks and read the Python; no typing yet.
- **True and False**: Python writes them with capital letters. A question like `button_a.is_pressed()` gives back `True` or `False`.
- **Nested ifs**: our blocks write `else:` followed by an indented `if`. Mention `elif` (else if) as Python's shorter way; learners meet it when they type in stage 2.
- **No hardware?** The on-screen micro:bit has buttons A and B to tap.
