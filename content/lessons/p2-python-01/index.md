---
id: p2-python-01
title: Hello, Python
phase: 2
grades: [7, 8, 9]
mechanism: display
history: "Guido van Rossum released the first version of Python in 1991. He named it after a British comedy show."
home_question: "Which line of Python made the micro:bit say Hi?"
electronics: [microcontroller]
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
  - Find the Python line that each block makes
  - Explain what `from microbit import *`, `display.scroll` and `sleep` do
  - Predict what a short Python program will show before running it
concepts: [Python, line, function, loop, indent]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can point to the Python line that each block makes
  - I can explain what display.scroll and sleep do
  - I can predict what the program shows before I run it
  - I can change a word or number in the Python and say what will change
prerequisites: [p2-mcu-01, p2-display-01]
next: p2-python-02
templates: []
starter_program: hello-python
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

The blocks you know are a picture of a program. Underneath, the micro:bit runs **Python**: words typed in lines. In this stage you **read** the Python that your blocks make. The blocks are above and their Python is below.

Open the starter program. Read the Python under the blocks. Talk with a partner:

- `from microbit import *` is the first line. What do you think it is for?
- What will the display show first? What will it show after that, and for how long?
- Some lines start further in than others. Which ones? Why might that be?

## Run

1. Tap **Run** under the on-screen micro:bit.
2. Watch the display. Was your prediction right?
3. Check the tick next to **It runs without an error** under the simulator.

## Investigate

1. Tap a block. Which Python line belongs to it? Do this for every block.
2. `sleep(500)` matches the **pause** block. What does 500 count? (Hint: 1000 of them make one second.)
3. Which lines are inside `while True:`? How can you tell? What does `while True:` do to them?
4. Find the colon `:` at the end of a line. What always comes on the line after a colon?

## Modify

1. Change the blocks so the display says your name. Watch the Python change as you do.
2. Make the heart beat faster. Which number in the Python changes?
3. Add a third picture to the loop. How many new Python lines appear?

## Make

Make a **name badge** program: it scrolls your name once, then shows two pictures over and over. Before you run it, write down the Python you expect the blocks to make. Then compare it with the Python under the blocks. Which lines did you get right?

## Try at home

1. Write three "commands" on paper, one per line, like a program: "Clap", "Wave", "Jump".
2. Put "Do this forever:" above the last two and move them in a little.
3. Your child is the micro:bit and does the program.
4. Swap: your child writes a program for you.
5. Talk about it: the lines that are moved in are the ones that repeat.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min share.
- **Where this fits**: the Python pathway is enrichment beyond CAPS (the CAPS Coding and Robotics strand is block-based). Use it with Grade 7–9 learners who finished the Phase 2 lessons, and in clubs.
- **Stage 1 (Read)**: the editor shows the blocks with their Python below and no typing. Learners change blocks and watch the Python. Typing starts in stage 2.
- **Big idea**: blocks and Python are the same program in two forms. Indents (the spaces at the start of a line) show which lines belong to a loop or an `if`.
- **No hardware?** Everything works on the on-screen micro:bit.
