---
id: servo
title: Servo
family: muscles
grades: [4, 5, 6, 7, 8, 9]
card: "A servo is a motor that turns to an exact angle and holds it, like 0, 90 or 180 degrees. Robots use servos to move arms, heads and grippers to a set position."
history: "Servos became common in radio-controlled model planes in the 1960s, moving rudders to an exact angle."
picture_alt: "A small blue servo (1) with a white arm on top (2) that can point to different angles, and three wires (3)."
stand_ins:
  - { item: "a cardboard pointer turned by hand to marked angles", note: "to act out a servo" }
real_part: "an SG90 micro servo"
voltage: "3–6 V"
lessons: [p2-art-01]
learn_first: [dc-motor]
related: [dc-motor, motor-driver]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Power it from a battery pack of 2 to 4 AA batteries; never force the arm round by hand while it is powered"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Inside the servo (1) is a small motor, gears and a sensor that knows the arm's (2) angle.
2. The micro:bit sends a signal on one of the three wires (3) that means "go to 90 degrees".
3. The servo turns until its sensor says 90, then holds there, even if you push a little.

## Try it

1. Make button A turn a servo to 0 degrees and button B to 180.
2. What angles would make a robot wave hello?
