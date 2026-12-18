---
id: p2-mcu-01
title: 'Microcontroller basics: the brain of a robot'
phase: 2
grades: [4, 5, 6]
mechanism: microcontroller
history: "In 1971 Intel made the 4004, the first computer processor on one chip. Microcontrollers followed soon after."
home_question: "What does a microcontroller do in a robot?"
electronics: [microcontroller, button, led, buzzer-speaker, battery-pack]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: RS.4.1 Microcontrollers - input, process and output; a block programming interface; LED and buzzer output (Grade 4 Term 1; 2021 draft, to confirm)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Say what a microcontroller is (a tiny computer on one chip that does one job over and over)
  - Sort the parts of a robot into input, process and output
  - Make a button press give a different output
concepts: [microcontroller, input, process, output, button, LED, buzzer]
safety:
  adult_help: false
  notes:
    - Power a real micro:bit only from its USB cable or its own 2 × AA battery pack. Never use coin or button cells
starter_program: button-heart
hardware: microbit
assessment:
  - I can say what a microcontroller does
  - I can name an input and an output on the micro:bit
  - I can change what happens when I press a button
checks:
  - q: What is a microcontroller?
    choices: [A tiny computer on one chip, A kind of battery, A small motor]
    answer: 0
  - q: Which of these is an input?
    choices: [An LED, A button, A buzzer]
    answer: 1
  - q: Which of these is an output?
    choices: [A button, A light sensor, An LED]
    answer: 2
  - q: 'A robot hears a clap and then waves. What is the "process" part?'
    choices: [The ears hearing the clap, The program deciding to wave, The arm waving]
    answer: 1
prerequisites: []
next: p2-display-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Every robot has a **brain**. In most small robots the brain is a **microcontroller**: a tiny computer on one chip. It does one job over and over, very fast: it checks its **inputs**, decides what to do (that is the **process**), and switches its **outputs** on or off.

The **micro:bit** is a small board with a microcontroller on it. It has inputs (buttons A and B, a light sensor, a temperature sensor) and outputs (25 LED lights and a buzzer).

Think about a toy robot with a button on its back. On your paper:

1. Draw the button on the left and the robot's face on the right.
2. Draw an arrow from the button to what you think happens inside the robot.
3. Write one word on the arrow: what does the robot's brain do?

Talk with a partner: what will happen when you press button A on the micro:bit in this lesson?

## Run

1. Tap **Open the starter program in the code editor** (near the end of this page).
2. Look at the blocks before you run them. Which block waits for button A?
3. Tap **Run**. The micro:bit shows a sleepy face.
4. Press **A** on the on-screen micro:bit. What do you see? What do you hear?
5. **A real micro:bit?** Tap **Send to micro:bit** (or **Download .hex**), then press A on the board. Does it do the same?

## Investigate

1. Make three columns on your paper: **Input**, **Process** and **Output**. Put each of these in the right column: button, light sensor, micro:bit, LED lights, buzzer, motor.
2. In the starter program, which block is the input? Which blocks are the outputs?
3. What does the micro:bit do when you press **B**? Why?
4. Open the **Python** tab. Find the line that checks button A. How does Python say "heart"?

## Modify

Change **one** thing at a time and run after each change:

| Change | Prediction | What happened |
|---|---|---|
| Button A shows a happy face instead of a heart | | |
| Button A plays a lower note | | |
| Button B shows a different picture | | |
| Button B plays a note too | | |

## Make

Draw your own robot's **brain map**. Put the micro:bit in the middle. On the left, draw its **senses** (inputs) with arrows going in. On the right, draw its **muscles** (outputs) with arrows coming out. Write what each one is.

Then pick one input and one output from your map and make them work on the on-screen micro:bit.

## Try at home

1. Play Brain and body. You are the robot's brain; your child is the body.
2. You give instructions one at a time: "Hand up. Hand down. Clap twice."
3. Your child only moves when you give an instruction.
4. Now add a sense: "If I touch your arm, sit down." Touch their arm and watch.
5. Talk about it: the microcontroller is the brain that reads senses and tells the motors and lights what to do.

## Teacher notes

- **Timing**: 5 min predict, 10 min run, 10 min investigate, 10 min modify, 10 min make and share.
- **Where it fits**: do this lesson after *Board care* and before any other coding lesson. Lessons that use the micro:bit show a "Do Microcontroller basics first" note until the learner has finished it; the note never stops anyone.
- **Big idea**: input → process → output. The microcontroller is the "process" in the middle. In the sort, the micro:bit goes in **Process**; the button and light sensor are **inputs**; the LEDs, buzzer and motor are **outputs**.
- **No micro:bits?** The whole lesson works on the on-screen micro:bit. Learners without a device can do the sort and the brain map on paper.
- **Sound**: browsers only play sound after a tap, so tap **Run** first. On a quiet classroom, turn the phone's sound down.
- **Common problems**: nothing happens on A (tap Run first); B does nothing (that's right: no block waits for B yet).
