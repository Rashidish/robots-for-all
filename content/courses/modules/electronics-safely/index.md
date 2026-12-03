---
id: electronics-safely
title: Electronics safely
minutes: 105
caps: [R.3, R.7, D.5, D.7]
standards: [3, 4, 9]
outcomes:
  - Connect sensors, LEDs, servos and motors with crocodile clips, a breakout board and a motor driver, as CAPS allows per grade
  - Keep every circuit battery-powered at low voltage, never mains
  - "Teach the parts of a robot: sensors, controller, actuators and power"
checks:
  - q: Which power source do we use for a motor in class?
    choices:
      - The wall socket through an adapter cut open
      - A battery pack of AA cells, about 3–6 V
      - A coin cell
    answer: 1
  - q: "Why does a motor need a motor driver, not the micro:bit pin directly?"
    choices:
      - It looks better
      - The driver makes the program shorter
      - The pin can’t give a motor enough current; the driver switches battery power to it
    answer: 2
  - q: A Grade 9 project uses a relay. What may it switch?
    choices:
      - A classroom light on the mains
      - A battery-powered load only
      - The school kettle
    answer: 1
status: in_review
ai_generated: true
reviewed_by: null
---

## Example

Mr Naidoo’s Grade 9 class builds a soil-moisture alarm for the school garden. The **moisture sensor** is the input, the **micro:bit** is the controller, and a **buzzer** and a small **pump** are the outputs. The pump runs from its own battery pack through a **motor driver**, because a micro:bit pin can’t give a motor enough current.

Before anyone connects anything, he reads the safety rules aloud: battery power only, about 3 to 6 volts; never mains; never coin or button cells; disconnect the battery before changing wires; keep water away from the micro:bit and the batteries. Each group shows him its circuit before connecting the battery.

CAPS lists which parts each grade may use: crocodile clips in Grade 7, a breakout board in Grade 8, a motor driver and external batteries in Grade 9.

## Try together

1. Open the Electronics tab. Read the topics for the motor driver, the battery pack and one sensor.
2. Open an Electronics map and find the four families: brain, senses, muscles and power.
3. List the parts your grade may use (CAPS hardware table) and the ones you have.
4. Write the safety rules you will read aloud, in your own words.

## Your turn

Plan a lesson where groups connect one sensor and one output. Include the parts list, your safety check before batteries go in, and what learners will test.
