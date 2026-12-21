---
id: p2-python-12
title: Write rock, paper, scissors
phase: 2
grades: [7, 8, 9]
mechanism: lists
history: "Around 1600 the Chinese writer Xie Zhaozhe wrote that hand games like rock, paper, scissors went back to the Han dynasty."
home_question: "How did the micro:bit choose rock, paper or scissors?"
electronics: [microcontroller, button, led]
interests: [games]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 3 Write - writing small programs from a near-empty file with hints (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Make a list and pick from it with `random.choice`
  - Write a program from a near-empty file using a loop, `if` and a list
  - Draw a picture for the display with `Image`
concepts: [list, random, choice, Image, if]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can make a list of three pictures
  - I can pick a random item from a list with random.choice
  - I can draw my own 5 × 5 picture with Image
  - I can find and fix a mistake from the error message
prerequisites: [p2-python-11]
next: p3-python-01
templates: []
starter_program: rock-paper-scissors
program_checks: [{ check: runs }]
hardware: microbit
track: python
stage: 3
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A list keeps several things in one variable, in square brackets: `[1, 2, 3]`. The micro:bit will keep three pictures in a list and choose one when you shake it, or press A.

Talk with a partner before you type:

- `random.choice([1, 2, 3])` gives back one item. Which ones can it give?
- Is the micro:bit's choice fair? How could you test it?

## Run

Write the program one hint at a time, and run it after each one.

1. At `# 1`, before the loop: make a list of three pictures: `hands = [Image.SQUARE_SMALL, Image.SQUARE, Image.SCISSORS]` (rock, paper, scissors).
2. At `# 2`, inside the loop: `if button_a.was_pressed():` and, indented under it, `display.show(random.choice(hands))`.

Tap **Run** and press A a few times. Look at the **Checks** under the simulator.

## Investigate

1. Take out `import random`. What does the message say when you press A?
2. Add a fourth picture to the list. Do you need to change any other line?
3. Leave out the `]` at the end of the list. Which line does the message point at?

## Modify

1. Draw your own rock: `Image("00000:09990:09990:09990:00000")`. Each group of five numbers is one row; 9 is bright, 0 is off.
2. Clear the display two seconds after the picture.
3. Make B show how many times you have pressed A (a variable, like the score keeper).

## Make

Make a **game for two micro:bits or two players**: each player presses their button, and the micro:bit shows both choices, one after the other, then a happy or sad face for player A. Test it ten times to check every result is right.

## Try at home

1. Play rock, paper, scissors ten times and write down what each player chose.
2. Did anyone choose one hand more than the others?
3. Could the other player use that to win more often?
4. Talk about it: the micro:bit's random.choice does not have favourites, so it cannot be predicted.

## Teacher notes

- **Timing**: 10 min predict, 25 min write and run, 15 min investigate and modify, 10 min share.
- **Stage 3 (Write)**: the editor opens with `random` imported and a loop. The steps under Run say what goes at each numbered hint.
- **Pictures**: `Image.SCISSORS` is built in; rock and paper use small and large squares until learners draw their own in Modify.
- **End of stage 3**: next comes stage 4 (Build), where learners build a whole project in Python from a plan.
- **Answer**: the list before the loop, then `if button_a.was_pressed():` / `display.show(random.choice(hands))`.
