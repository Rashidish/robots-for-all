---
id: p2-lab-05
title: A light that senses light
phase: 2
grades: [6]
mechanism: light-sensor
history: "Light sensors began in 1873, when Willoughby Smith noticed that selenium let electricity through more easily in light."
home_question: "How can a garden light know when the sun is shining?"
electronics: [light-sensor, led, battery-pack]
interests: [home, nature]
syllabus_links:
  - subject: Natural Sciences and Technology
    topic: Energy and change - systems to solve problems using circuits (Grade 6 Term 3; to confirm against CAPS)
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: Robotics - sensors as inputs that measure the world (Grade 6; to confirm)
duration_minutes: 50
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab, qty: 1 }
  - { item: "real parts (optional): 3 × AA battery holder, light-dependent resistor (LDR), red LED, breadboard, jumper wires", qty: 1, substitute: the on-screen lab only }
outcomes:
  - Explain that a light sensor (LDR) changes its resistance with light
  - Build a circuit where light controls an LED
  - Measure how the current changes from dark to bright
concepts: [sensor, light-dependent resistor, resistance, input, control]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in a holder. Never use coin or button cells, and never mains electricity
    - Never shine a torch or a phone light into anyone's eyes when testing
lab: lab-light-sensor
hardware: none
evidence:
  circuit: required
  notes: optional
assessment:
  - I can explain what happens to an LDR's resistance in the dark and in bright light
  - I can build a circuit where light controls an LED
  - I can use the meter to show how the current changes with light
prerequisites: [p2-lab-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A **light-dependent resistor (LDR)** is a resistor whose ohms change with light: about 100 000 Ω in the dark and about 1 000 Ω in bright light. It is a **sensor**: it measures the world.

Open the lab below. An LED is lit through a 220 Ω resistor. It is always on.

Talk with a partner:

- If you swap the resistor for an LDR, what will the LED do in the dark? In bright light?
- Is the LDR still keeping the LED safe in bright light?

## Run

1. Look at the **Challenge** box: the LED must light **only** when light shines on the sensor.
2. Tap **Meter** and the LED. Write down the current.

## Investigate

1. Remove the resistor (**Choose**, the resistor, **Remove**).
2. Put a **Light sensor (LDR)** in its place, in the same two rows.
3. Tap the light sensor and move its **light** setting from dark to bright. Watch the LED, and the current in mA.

   | Light | Current (mA) | LED |
   |---|---|---|
   | Dark | | |
   | Half | | |
   | Bright | | |

4. Why is the LED not as bright as with the 220 Ω resistor?

## Modify

1. Meet every check in the **Challenge** box.
2. Change the battery pack to 4 cells (6 V). Is the LED still safe in bright light? Use the meter.
3. Swap the LED for a **Buzzer**. Does it sound in the light? Why might it not? (A buzzer needs at least about 2 V.)

## Make

Design a **sunrise detector** for a chicken coop: a light that comes on when the sun is up, so the farmer can see from the house that morning has come. Test it at dark, half and bright, write down your results and hand in your circuit. What would you need to make a **night light** instead (on in the dark)? (Hint: the micro:bit can decide; see *Automatic night light*.)

## Try at home

1. Look for lights that switch on or off by themselves: garden lights, streetlights, a phone screen that dims.
2. Ask your child: what sensor do they use?
3. Cover a phone's top edge in a bright room: the screen often gets darker. Your child explains why.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 20 min investigate and modify, 10 min make.
- **Big idea**: a sensor turns something in the world (light) into an electrical change (resistance). Here the light controls the current directly; with a micro:bit, a program can decide what to do with the measurement.
- **Why not a night light?** An LDR in line makes the LED brighter in light. Switching on in the dark needs a decision: a transistor or a microcontroller. That is why *Automatic night light* uses the micro:bit.
- **Real LDRs** vary a lot; let learners measure rather than trust the numbers.
