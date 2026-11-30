---
id: encoder
title: Encoder
family: senses
grades: [7, 8, 9]
card: "An encoder counts how far a wheel or joint has turned. A disc with slots spins past a light; each slot is one count, so the robot knows how far it has moved."
history: "Ball computer mice from the 1980s used two slotted encoder wheels to count how far the ball rolled."
picture_alt: "A wheel (1) with a slotted disc on its axle (2), and a sensor that shines light through the slots (3)."
stand_ins:
  - { item: "a bicycle wheel with a peg in the spokes: count the clicks" }
real_part: "a slotted encoder disc and an optical sensor, or a motor with a built-in encoder"
lessons: []
learn_first: [dc-motor]
related: [dc-motor, motion-sensor]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Keep fingers away from spinning wheels; switch the motor off before you touch the disc"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. The wheel (1) and the slotted disc (2) turn together on one axle.
2. The sensor (3) shines light through the disc. Each time a slot passes, the light gets through and the count goes up by one.
3. With 20 slots, 20 counts is one full turn. The robot multiplies by the wheel's size to know how far it went.

## Try it

1. Cut a card disc with 8 slots. Turn it slowly past a torch and count the flashes for one turn.
2. If a wheel goes round 3 times, how many counts is that with 8 slots?
