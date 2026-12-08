---
id: motor-driver
title: Motor driver
family: muscles
grades: [6, 7, 8, 9]
card: "A motor driver is a switch box between the micro:bit and the motors. The micro:bit sends small signals, and the driver passes the battery's bigger current to the motors, forwards or backwards."
history: "Transistors, invented at Bell Labs in 1947, let a tiny signal switch a big current: the heart of every motor driver."
picture_alt: "A small motor driver board (1) with a chip marked L9110S (2), pins for the micro:bit's signals on one side (3) and screw terminals for two motors on the other (4)."
stand_ins:
  - { item: "none: a motor needs a driver to be controlled by a micro:bit", note: "a switch and a battery pack can turn it on by hand" }
real_part: "an L9110S two-motor driver board"
voltage: "3–6 V"
lessons: [p2-motor-01, p2-lab-10]
learn_first: [dc-motor]
related: [dc-motor, microcontroller]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: true
  notes:
    - "The motors get their power from a battery pack of 2 to 4 AA batteries; connect its minus to the micro:bit's GND as the lesson shows"
    - "An adult checks the wiring before the first switch-on"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. The micro:bit can only give a tiny current: enough for a light, not a motor.
2. The driver board (1) has a chip (2) with electronic switches inside. The micro:bit's signals (3) tell the switches which way to open.
3. The switches let the battery's current flow through each motor (4) forwards, backwards, or not at all.

## Try it

1. Follow the wiring diagram in the Go and stop lesson. Which pins drive the left motor?
2. What happens if both signal pins for one motor are on together?
