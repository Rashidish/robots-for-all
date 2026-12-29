---
id: p2-gears-01
title: Gears your code turns
phase: 2
grades: [7]
mechanism: gear
art: gears
history: "In 1781 James Watt patented the sun and planet gear, which turned a steam engine's rocking beam into turning motion."
home_question: "How many turns did the gears make when the motor ran for 3 seconds?"
machines: [gear-train]
electronics: [microcontroller, dc-motor]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Robotics - actuators (motors) controlled by a program, with timing (to confirm)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Mechanical systems - gears, speed and direction of rotation (to confirm)
  - subject: Mathematics
    topic: Ratio and rate (teeth, turns and turns a minute)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
outcomes:
  - Use a pause between motor blocks to run a motor for a set time
  - Work out how many turns a gear makes from the motor's speed and the time it runs
  - Explain how the number of teeth changes how fast the last gear turns, and why meshing gears turn opposite ways
concepts: [actuator, motor, pause, timing, gear train, driver gear, follower gear, gear ratio]
safety:
  adult_help: false
  notes:
    - This lesson runs on the on-screen micro:bit and needs no wires or batteries
    - If you build it with a real motor later, use only AA batteries in holders and a motor driver, never a wall plug or coin cells
starter_program: three-seconds
machine_drive: gear-train
hardware: none
program_checks:
  - { check: runs }
assessment:
  - I can make a motor run for a set time with a pause between two motor blocks
  - I can count how many turns the driver gear makes in 3 seconds
  - I can work out how many turns the follower gear makes from the teeth
  - I can explain why two meshing gears turn opposite ways
prerequisites: [p2-motor-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Open the starter program. Beside the on-screen micro:bit is a **gear train**: two gears that mesh. The program's motor turns the small gear, the **driver** (12 teeth). It turns the big gear, the **follower** (36 teeth).

At full speed the motor turns the driver gear **60 times a minute**: one turn every second.

Talk with a partner:

- What will the program do when it starts? When you press A?
- How many turns will the driver gear make before it stops? And the follower gear?
- Which way will the follower gear turn: the same way as the driver, or the other way?

## Run

1. Tap **Run** under the on-screen micro:bit.
2. Press **A**. Watch the gears and the words under them.
3. Count the turns of both gears. Was your prediction right?

## Investigate

1. What do the words under the gears say while the motor runs? And when it stops?
2. Find the **pause** block. What does the number 3000 mean? Why does the motor stop by itself?
3. The driver has 12 teeth and the follower has 36. Which one turns faster? How many driver turns make one follower turn?
4. Which way does the follower gear turn? Why?

## Modify

1. Make the motor run for 5 seconds instead of 3. How many turns does the driver gear make now?
2. Add a **motor reverse** block, a pause and a **motor stop** block, so the gears turn back the other way after a short rest.
3. Make button B stop the motor at once.

## Make

Change your program so the follower gear makes exactly **2 turns** and stops. Then open the **Gear train** Try it on the Machines tab and add a third gear in the middle, an **idler**: which way does the last gear turn now? Explain to a partner how you worked out the time, using the teeth and the motor's speed.

## Try at home

1. Find two round things that can roll against each other, like two lids or two cups.
2. Your child turns one slowly with a finger while you count its turns.
3. Count how many times the other one turns. Is it the same, more or fewer?
4. Try a big one against a small one. Which turns faster?
5. Talk about it: gears are wheels that pass turning on, and their size changes the speed.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min make and share.
- **No hardware needed**: the gear train beside the on-screen micro:bit is driven by the program's motor. Full speed (100%) is 60 turns a minute, so 3 seconds is 3 turns of the driver gear and 1 turn of the follower (12 teeth against 36). The Make task needs 6 seconds (6000).
- **Working it out**: follower turns = driver turns × driver teeth ÷ follower teeth. The idler's teeth don't change the follower's speed, only its direction.
- **Common problems**: the gears don't move (the program isn't running: tap Run, then press A); the gears keep turning (the motor stop block is missing after the pause).
- **Big idea**: a program decides **when** and **for how long** a motor runs; the gears decide **how fast** and **which way** the last part turns.
