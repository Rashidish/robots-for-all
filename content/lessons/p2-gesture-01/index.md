---
id: p2-gesture-01
title: Steer a robot with your hand
phase: 2
grades: [6, 7, 8, 9]
mechanism: ai
history: "In 1948, William Grey Walter built robot tortoises in England that steered towards light using a simple sensor and two valves."
home_question: "Which hand moves did your robot follow, and what did it do when it wasn't sure?"
ai: [movement, robots-and-ai-together]
electronics: [microcontroller, motor-driver]
interests: [games]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Robotics - inputs, processing and outputs to control motors (2021 draft, to confirm)
duration_minutes: 90
cost_estimate_zar: 0
parts:
  - { item: phone or tablet with the Robots For All AI Lab, qty: 1 }
  - { item: the two-motor robot from Two motors - turning, qty: 1, substitute: the on-screen robot in the Robot view }
  - { item: BBC micro:bit and USB cable, qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
outcomes:
  - Train an AI on four hand moves (tilt forward, back, left, right)
  - Drive a robot from the AI's guess with when the AI sees blocks
  - Make the robot stop when the AI is not sure enough
concepts: [gesture, sure enough, motor, stop by default]
safety:
  adult_help: false
  notes:
    - Test the robot on the floor in a clear space, slowly at first, and keep fingers away from the wheels
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
assessment:
  - I can train an AI on four hand moves
  - I can make the robot drive from the AI's guess
  - I can explain why the robot should stop when the AI is not sure
  - I can improve my AI when the robot goes the wrong way
evidence:
  notes: required
  photos: { min: 0, max: 2, shots: [working] }
  answer_sheet: optional
prerequisites: [p2-moves-01, p2-motor-03]
next: p2-scam-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

You will hold a micro:bit like a steering wheel and tilt it. An AI learns your four tilts (forward, back, left, right) plus *still*, and the robot follows.

Predict: what should the robot do when the AI is only 40% sure of a tilt? Why does that matter for a real robot?

## Run

1. In **AI Lab → Teach it moves** ([/ai/move/](/ai/move/)), connect the micro:bit (or hold the phone the way you will hold the micro:bit). Make five groups: *forward*, *back*, *left*, *right*, *still*.
2. Give five examples of each tilt, train, and test.
3. Tap **Use it in code**. For each group, add **when the AI sees** with drive blocks: *forward* drives both motors forward, *left* turns left, and so on. *Still* stops both motors.
4. Try it with the on-screen robot first, then a real one if you have it.

## Investigate

1. Set **AI sure enough at** 70 %. What does the robot do when you hold the micro:bit half-tilted?
2. Why is *still → stop* the most important group? What would happen without it?
3. Which tilt does the AI mix up? Watch the bars as you tilt slowly.
4. Read *Robots and AI together*: which part of your robot senses, which decides and which moves?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Speed 30 % instead of 60 % | | |
| *AI sure enough at* 90 % | | |
| More examples of the tilt it mixes up | | |
| Button B stops the robot whatever the AI sees | | |

## Make

Set up a course with two cups as gates. Steer your robot through it by hand tilts only. Write what you changed in your AI to make it easier to steer, and photograph your robot at the finish.

## Try at home

Show someone at home how you steer by tilting (the on-screen robot works on any phone). Ask them: should a robot keep going when it isn't sure, or stop? Why?

## Teacher notes

- Program the robot to stop by default: this is the safety habit for every robot that follows an AI.
- Groups without a robot can do the whole lesson with the on-screen robot.
- Prerequisites: *Teach a micro:bit your moves* and *Two motors - turning*.
