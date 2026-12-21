---
id: p3-python-01
title: A maze solver in Python
phase: 3
grades: [7, 8, 9]
mechanism: sensor-control
history: "Micromouse, a contest where small robots race through mazes, began in the late 1970s and is still held today."
home_question: "What rule did your robot follow to get out of the maze?"
electronics: [microcontroller, light-sensor, dc-motor, motor-driver, battery-pack]
interests: [games]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 4 Build - a whole project in Python from a plan (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - plan, write, test and improve a program for a real problem (to confirm)
duration_minutes: 90
cost_estimate_zar: 10
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: the line-following robot from Follow the line, qty: 1, substitute: the on-screen robot in the Robot view }
  - { item: black insulation tape (19 mm), qty: 1, part: insulation-tape, substitute: a thick black koki line on white paper }
outcomes:
  - Plan a whole robot program as numbered steps, then write it in Python
  - Use two line sensors, two motors and `if` / `elif` / `else` to follow one edge of a line
  - Test on more than one maze and improve the program
concepts: [plan, algorithm, left-hand rule, elif, sensor, test]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders (3 V). Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
    - Run the robot on the floor, away from stairs, table edges and water
assessment:
  - I can write a plan as numbered steps before I code
  - I can write a loop with if, elif and else that reads two sensors
  - I can make my robot reach the finish of two different line mazes
  - I can explain why the left-hand rule gets out of a joined maze
prerequisites: [p2-python-12, p3-linemaze-01]
next: p3-python-02
templates: []
starter_program: maze-solver
world: line-maze
program_checks: [{ check: runs }, { check: goal }]
hardware: microbit-motor
track: python
stage: 4
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

This is stage 4 (Build): you get an empty file and a problem. You plan the program, write it, test it and make it better.

**The problem**: the robot must find the finish of a line maze it has never seen, using the **left-hand rule**: keep the line's left edge under the left sensor.

Plan on paper first. Answer these with your partner:

- What should the wheels do when the **left** sensor sees the line?
- What should they do when only the **right** sensor sees it?
- What should they do when **neither** sees it? (Hint: turn until the left sensor finds the line again.)

## Run

Write the program from your plan:

1. Inside a `while True:` loop, read `rfa_robot.line("left")` and `rfa_robot.line("right")`.
2. Use `if`, `elif` and `else` for the three cases on your plan. Set each wheel with `rfa_robot.motor("left", speed)` and `rfa_robot.motor("right", speed)`.
3. End the loop with a short `sleep(20)`.

Tap **Run** and watch the robot in the Robot view and the **Checks** under the simulator.

## Investigate

1. Show an arrow on the display for each case. Which case runs most often?
2. Change the maze number in the Robot view. Does your program still reach the finish?
3. Make the robot faster. When does it start to miss junctions?

## Modify

1. Change the program to the **right-hand rule**. Which is faster on this maze?
2. Count the dead ends the robot finds, and show the count when it reaches the finish.

## Make

Tape a line maze on the floor (or print one with **Print course**), send your program to the real robot and race another team. Write down what you changed to make it work on the real floor.

## Try at home

1. Draw a small maze on paper, with paths that all join.
2. Put a finger at the start and keep your left hand's finger on the left wall all the way.
3. Did you reach the end? Did you visit dead ends on the way?
4. Talk about it: a rule that always works is called an algorithm.

## Teacher notes

- **Timing**: 20 min plan, 30 min write and test, 20 min investigate and modify, 20 min real robot.
- **Stage 4 (Build)**: the starter is an empty file with the imports. Learners plan first; ask to see the plan before they type. The helper explains errors but does not write the whole program at this stage.
- **What a working program needs** (no full answer here, so learners do the writing; the helper will not write it either): a `while True:` loop; `if rfa_robot.line("left"):` pivots left (left wheel 0, right wheel forward); `elif rfa_robot.line("right"):` turns gently right; `else:` spins right (left forward, right a little backward) until the left sensor finds the line; `sleep(20)` at the end of the loop. The same rule as the *Line maze* starter, so its blocks are the teacher's answer key.
- **Electrical design check (CLAUDE.md §8)**: no new wiring; the robot from *Follow the line* (2 × AA, 3 V). No coin cells, no mains.
