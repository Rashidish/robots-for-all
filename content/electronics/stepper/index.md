---
id: stepper
title: Stepper motor
family: muscles
grades: [7, 8, 9]
card: "A stepper motor turns in small exact steps instead of spinning freely. Count the steps and you know exactly where it is, so 3D printers and plotters use steppers."
history: "Stepper motors moved the heads of early computer disk drives and printers in the 1970s, in exact small steps."
picture_alt: "A round stepper motor (1) with a shaft (2) and a plug with several wires (3) to its driver board."
stand_ins:
  - { item: "a clock's second hand, which also moves in steps" }
real_part: "a 28BYJ-48 stepper motor with its driver board"
voltage: "5 V"
lessons: []
learn_first: [dc-motor]
related: [dc-motor, servo]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Use its own driver board and a 4 × AA battery pack (about 5 V); it gets warm, so don't hold it for long while it runs"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Inside the motor (1) are several coils around the shaft (2). Switching them on one after the other pulls the shaft round one small step at a time.
2. The driver board switches the coils through the wires (3) in the right order.
3. A full turn might be 2048 steps, so the robot can turn exactly 90 degrees by counting 512 steps.

## Try it

1. If a full turn is 2048 steps, how many steps is a quarter turn? A half turn?
2. Why is a stepper better than a DC motor for drawing a straight line on a plotter?
