---
id: p2-python-04
title: Robot moves in Python
phase: 2
grades: [7, 8, 9]
mechanism: motor-control
history: "In 1967 children first programmed a turtle robot to draw with a pen, using the Logo language."
home_question: "Which Python line made the robot turn, and how did it know how long to turn?"
electronics: [microcontroller, dc-motor, motor-driver, battery-pack]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 1 Read - reading Python made from blocks (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Read our robot calls in Python (`rfa_robot.motor`, `rfa_robot.stop`, `rfa_robot.pen`)
  - Explain how `for _ in range(4):` repeats the steps of a square
  - Predict how a change to a number changes the robot's path
concepts: [module, import, function call, argument, loop]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
    - With a real robot, keep fingers and hair away from the wheels while it runs
assessment:
  - I can find the Python line that makes the robot go forward
  - I can explain what "left" and the speed inside rfa_robot.motor(...) mean
  - I can predict how the square changes when I change a pause
  - I can explain why the program has import rfa_robot
prerequisites: [p2-python-03, p2-motor-01]
next: p2-python-05
templates: []
starter_program: robot-square
world: art-floor
track: python
stage: 1
program_checks: [{ check: runs }]
hardware: microbit-motor
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Our robot calls live in a **module** called `rfa_robot`. A module is a file of ready-made Python that a program brings in with `import`.

Open the starter program. It opens in the **Robot** view on the art floor. Read the Python below the blocks. Talk with a partner:

- Find `import rfa_robot`. What would happen without it?
- In `rfa_robot.motor("left", max(0, min(100, 60)))`, what do `"left"` and `60` tell the robot? (`max` and `min` keep the speed between 0 and 100.)
- What happens when the program starts, before any button is pressed?
- What shape will the pen draw? How big?

## Run

1. Tap **Run**, then press **A**. Watch the robot in the Robot view.
2. Was the shape what you predicted? Check the tick under the simulator.

## Investigate

1. Find the lines that make one side of the square, and the lines that make one turn. Which numbers set how long each lasts?
2. Find `for _ in range(4):`. How many times does it repeat? Which lines repeat?
3. `rfa_robot.pen(True)` and `rfa_robot.pen(False)`: which puts the pen down?
4. The same program works on a real robot. Which part of the program says which pins to use? (Hint: none of it does.)

## Modify

1. Make the square bigger. Which number changes in the Python?
2. Make a triangle instead of a square. What has to change: the number of repeats, the turn time, or both?
3. Lift the pen for the last side, so the square has a gap.

## Make

Make a **robot signature**: a short path that draws your initial (an L, a T or a V are good to start with). Plan the moves as Python lines on paper first, then build the blocks and compare.

## Try at home

1. Your child is the robot. You are the programmer.
2. Write a program on paper: "Repeat 4 times: walk 3 steps, turn right."
3. Your child follows it exactly. What shape did they walk?
4. Change one number (3 steps to 5) and try again. What changed?
5. Talk about it: the repeat makes the program short, and the numbers set the size and the turn.

## Teacher notes

- **Timing**: 10 min predict, 15 min run, 20 min investigate and modify, 15 min make and share.
- **Robot calls, not pins** (ADR-0008): `rfa_robot.motor("left", 100)` says what the robot should do; the robot's wiring decides which pins carry it, so the same Python runs on the on-screen robot and a real one.
- **Stage 1 ends here.** Stage 2 (Edit) starts with typing Python straight into the editor.
- **No hardware?** The Robot view shows the robot and the pen line.
