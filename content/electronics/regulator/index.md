---
id: regulator
title: Voltage regulator
family: power
grades: [7, 8, 9]
card: "A regulator takes a battery's changing voltage and gives out a steady one, like 3.3 V for a microcontroller, even as the batteries run down."
history: "Clarence Zener described the Zener effect in 1934. Zener diodes became a simple way to keep a voltage steady."
picture_alt: "A battery pack (1) giving between 4 and 6 volts into a small regulator (2), which gives a steady 3.3 volts out to a board (3)."
stand_ins:
  - { item: "the micro:bit's own regulator, already on the board", note: "no extra part needed" }
real_part: "a 3.3 V or 5 V regulator board"
voltage: "3–6 V in, 3.3 V out"
lessons: []
learn_first: [voltage-current]
related: [voltage-current, battery-pack]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Put at most 6 V in; regulators get warm, so don't touch one while it runs"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Batteries (1) start at a higher voltage and slowly drop as they run down.
2. The regulator (2) turns whatever comes in into a steady voltage out, a bit like a tap that keeps the flow even.
3. The board (3) gets the same 3.3 V all day, so it doesn't reset or behave strangely.

## Try it

1. Why would a robot act strangely when its batteries are nearly flat?
2. Look at a micro:bit: can you find its small regulator chip near the battery socket?
