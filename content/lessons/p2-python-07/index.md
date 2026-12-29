---
id: p2-python-07
title: Edit a line follower in Python
phase: 2
grades: [7, 8, 9]
mechanism: sensor-control
art: follower
history: "Factories used robot carts that followed painted lines on the floor from the 1950s."
home_question: "What did your robot do when the left sensor saw the line?"
electronics: [microcontroller, ir-proximity-sensor, dc-motor, motor-driver]
interests: [transport]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 2 Edit - changing a working program in typed Python (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Change a line follower's speeds and turn rule in Python
  - "Rewrite a nested `else: if` as `elif`"
  - Test changes against a goal and keep the best one
concepts: [sensor, elif, speed, tune, test]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
    - With a real robot, keep fingers and hair away from the wheels while it runs
assessment:
  - I can explain what rfa_robot.line("left") gives back
  - I can change the speeds and say how the robot changes
  - I can rewrite else and if as elif and the robot still works
  - I can get the robot to the finish and explain my best change
prerequisites: [p2-python-06, p2-line-01]
next: p2-python-08
templates: []
starter_program: follow-the-line
world: follow-the-line
track: python
stage: 2
program_checks: [{ check: runs }, { check: goal }]
hardware: microbit-motor
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

This is the line follower from the blocks lesson, now as Python. It opens in the **Robot** view on a line track.

Read the program. Talk with a partner:

- `rfa_robot.line("left")` is `True` when the left sensor sees the line. What do the wheels do then?
- Which lines run when neither sensor sees the line?
- What will happen if both speeds of 60 become 90?

## Run

1. Tap **Run** and watch the robot.
2. Does it reach the finish? Look at the **Checks**.

## Investigate

1. Change every `60` to `90`. Run again. Faster, or off the line?
2. Change the `0` speeds to `20`. What happens on the bends?
3. Python has a shorter way to write `else:` followed by an `if`: `elif`. Rewrite the program with `elif` and remove one level of indent. Does it still work?
4. `max(0, min(100, 60))` keeps the speed between 0 and 100. Can you write just `60` instead? Why might the blocks write it the long way?

## Modify

1. Find the fastest speeds that still reach the finish. Keep a list: speed, time, finished or not.
2. Show an arrow on the display for each turn: left, right or straight.
3. Make the robot stop when both sensors see the line.

## Make

**Tune for time.** Change one thing at a time (straight speed, turn speed, slow wheel speed) and keep your best time with the goal check ticked. Explain your best change to another group, showing them the Python lines you changed.

## Try at home

1. Make a line on the floor with string or tape.
2. Your child walks along it with eyes on their feet: "If my left foot is off the line, step right. Elif my right foot is off, step left. Else, go straight."
3. Try it slowly, then faster. When does it go wrong?
4. Talk about it: a robot checks its sensors many times a second and chooses each time.

## Teacher notes

- **Timing**: 10 min predict, 15 min run, 20 min investigate and modify, 15 min make and share.
- **Stage 2 (Edit)**: the editor opens in typed Python made from the starter blocks. The Blocks tab stays as a picture of where the program started; it does not change as learners type. The code keyboard bar, Finish the word and the friendly error messages help on a phone.
- **The goal check** ticks when the robot finishes the track's challenge in the Robot view.
- **elif**: Investigate 3 is the first time learners restructure code rather than change values; pair learners so one reads while the other types.
