---
id: p2-python-11
title: Write a robot's journey
phase: 2
grades: [7, 8, 9]
mechanism: motor
history: "Shakey, built at the Stanford Research Institute from 1966, was the first mobile robot that could plan its own route."
home_question: "How did you work out how long the motor should run?"
electronics: [microcontroller, dc-motor, motor-driver, battery-pack]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 3 Write - writing small programs from a near-empty file with hints (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit and robot (no motor needed) }
  - { item: the motor, motor driver and wiring from Go and stop, qty: 1 }
  - { item: AA batteries, qty: 2, part: aa-battery, substitute: rechargeable AA batteries }
outcomes:
  - Write a robot program from a near-empty file using `rfa_robot`
  - Turn an algorithm in numbered steps into Python
  - Test and change times until the robot reaches its goal
concepts: [algorithm, motor, speed, time, test, debug]
safety:
  adult_help: true
  notes:
    - Use only AA batteries in holders (3 V). Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
    - An adult checks all the wiring before the motor batteries go in
    - Test moving models on the floor or a large table with a barrier, away from the edge
assessment:
  - I can make the motor go forward, backward and stop with rfa_robot
  - I can turn numbered steps into lines of Python
  - I can change a time and test again until the robot reaches its goal
prerequisites: [p2-python-10, p2-motor-02]
next: p2-python-12
templates: []
starter_program: box-and-back
world: box-and-back
program_checks: [{ check: runs }, { check: goal }]
hardware: microbit-motor
track: python
stage: 3
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

The robot starts at home (the dotted area). It must drive forward into the box (the striped area), stop, then reverse and stop back at home.

Write the algorithm as numbered steps on paper first. Then talk with a partner:

- `rfa_robot.motor("left", 100)` drives forward. What do you think `rfa_robot.motor("left", -100)` does?
- Will the robot need the same time to go back as to go forward? Why?

## Run

Write the program one hint at a time.

1. At `# 1`: drive forward with `rfa_robot.motor("left", 100)`, then `sleep(1000)`.
2. At `# 2`: stop with `rfa_robot.stop()`, then wait half a second with `sleep(500)`.
3. At `# 3`: drive back with `rfa_robot.motor("left", -100)`, the same `sleep`, then `rfa_robot.stop()`.

Tap **Run** and watch the robot in the Robot view and the **Checks** under the simulator.

## Investigate

1. Did the robot reach the box? Change the first `sleep` a little at a time until it stops inside it.
2. Write `rfa_robot.Stop()` with a capital S. What does the message under the code say?
3. What happens if you forget `rfa_robot.stop()` at the end?

## Modify

1. Make the robot go at half speed. What else must you change so it still reaches the box?
2. Show an arrow on the display that points the way the robot is going.

## Make

Make a **delivery robot** that goes to the box, waits there three seconds while the display counts down 3, 2, 1 (someone takes the delivery), then comes home. Keep both checks ticking.

## Try at home

1. Pick a spot a few steps away and walk there with your eyes open, counting your steps.
2. Now close your eyes and walk the same number of steps, with an adult watching.
3. Did you stop in the same place? Why not?
4. Talk about it: a robot that only counts time has the same problem. Sensors help it check where it is.

## Teacher notes

- **Timing**: 10 min predict and algorithm, 25 min write and test, 15 min modify, 10 min share.
- **Stage 3 (Write)**: the editor opens in typed Python with `rfa_robot` imported and no blocks. The steps under Run say what goes at each numbered hint.
- **Robot calls**: `rfa_robot` drives the on-screen robot and a real one the same way (robot profiles, not pins), so the program flashed to a real micro:bit drives the cart from *Go and stop*.
- **The checks**: the goal check ticks when the robot has been in the box and stops at home.
- **Answer**: about one second forward at 100, half a second stopped, about one second back (no button press: the robot sets off when the program starts). Learners should find the times by testing.
