---
id: p2-lab-09
title: A dark detector with a voltage divider
phase: 2
grades: [8, 9]
mechanism: light-sensor
history: "Gustav Kirchhoff described in 1845 how voltage shares out around a circuit, the rule behind every voltage divider."
home_question: "Why do streetlights switch on by themselves in the evening?"
electronics: [microcontroller, light-sensor, voltage-current, led]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Robotics - analogue sensors and thresholds (Grade 8-9; to confirm against CAPS)
  - subject: Natural Sciences
    topic: Energy and change - series circuits and resistance (Grade 8-9; to confirm against CAPS)
duration_minutes: 55
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab and code editor, qty: 1 }
  - { item: "real parts (optional): micro:bit with an edge-connector breakout, light-dependent resistor (LDR), 10 kΩ and 220 Ω resistors, LED, breadboard, jumper wires", qty: 1, part: microbit, substitute: the on-screen lab only }
outcomes:
  - Build a voltage divider with an LDR and a fixed resistor
  - Read an analog pin as a number from 0 to 1023
  - Choose a threshold that turns a light on in the dark
concepts: [voltage divider, analog input, 0 to 1023, threshold, light-dependent resistor]
safety:
  adult_help: false
  notes:
    - Power the micro:bit only from the USB cable or its own 2 × AA battery pack. Never use coin or button cells, and never mains electricity
    - Never shine a torch or a phone light into anyone's eyes when testing
starter_program: dark-detector
lab: lab-light-meter
hardware: microbit
evidence:
  code: optional
  circuit: required
  notes: optional
assessment:
  - I can build a voltage divider and explain how it shares the 3 V
  - I can read the light level from an analog pin
  - I can choose and test a threshold for a dark detector
prerequisites: [p2-lab-05, p2-lab-08]
next: p2-lab-10
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

In *A light that senses light* the LDR controlled an LED directly. Now the micro:bit will **measure** the light and **decide**, so the LED can come on in the **dark**.

An **analog** pin reads the voltage as a number: **0** for 0 V up to **1023** for 3 V.

Open the lab below. The LDR goes from 3V to P1. The starter program lights the LED on P0 when P1 reads less than 300.

Talk with a partner:

- With only the LDR joined to P1, what voltage will P1 have, light or dark? (Hint: is any current flowing?)
- What could you add so that the voltage on P1 changes with the light?

## Run

1. Open the starter program in the code editor, then open the lab here and run **Dark detector**.
2. Choose the light sensor and set it to dark. Does the LED come on?
3. Tap **Meter** and measure the volts from P1 to GND.

## Investigate

1. No current flows through the LDR into the pin, so there is no voltage drop across it: P1 sits at 3 V, light or dark.
2. A **voltage divider** is two resistors in series from 3V to GND. The voltage in the middle depends on how big each one is: V = 3 V × R(bottom) ÷ (R(top) + R(bottom)).
3. With 10 kΩ at the bottom: work out P1 in the dark (LDR about 100 kΩ) and in bright light (about 1 kΩ). Turn your answers into numbers from 0 to 1023.

   | Light | LDR | P1 volts | Reading |
   |---|---|---|---|
   | Dark | 100 kΩ | | |
   | Bright | 1 kΩ | | |

## Modify

1. Tap **Stop**. Put a 10 kΩ **Resistor** from P1's row to GND's row (on the right-hand side, with a wire across from row 2).
2. Run the program. Move the light from dark to bright. When does the LED switch? Watch the **Challenge** box in the dark.
3. Measure P1 with the meter at three light levels. Do your sums from Investigate match?
4. Change the threshold from 300 to another number. What happens at dusk (half light)?

## Make

Make a **smart streetlight**: off in daylight, dim in half light (use **analog write**), bright in the dark. Test it at three light levels and record P1's reading for each. Hand in your circuit and program.

## Try at home

1. Look for lights that switch on by themselves at dusk: streetlights, security lights, garden lights.
2. Ask your child: how does the light know it is getting dark?
3. Your child explains how the sensor turns light into a number and the program compares it to a threshold.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 25 min investigate and modify, 10 min make.
- **Big idea**: a sensor whose resistance changes needs a voltage divider to turn that change into a voltage the microcontroller can read.
- **Expect**: in the lab, dark gives about 0.27 V (about 93) and bright about 2.7 V (about 930). Real LDRs vary widely, which is why learners test and choose their own threshold.
- **Links**: *Automatic night light* uses the micro:bit's built-in light sensor (the display); this lesson builds the sensor circuit itself.
