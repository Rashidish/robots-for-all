---
id: p2-lab-07
title: A traffic light
phase: 2
grades: [7]
mechanism: circuit
history: "The first electric traffic light with red and green lights was put up in Cleveland, USA, in 1914."
home_question: "In what order do the lights of a traffic light change?"
electronics: [microcontroller, led, breakout-board]
interests: [transport]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequences with timing that control outputs (Grade 7; to confirm against CAPS)
duration_minutes: 50
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab and code editor, qty: 1 }
  - { item: "real parts (optional): micro:bit with an edge-connector breakout, red, yellow and green LEDs, 3 × 220 Ω resistors, breadboard, jumper wires", qty: 1, part: microbit, substitute: the on-screen lab only }
outcomes:
  - Control three outputs from three pins in a timed sequence
  - Find and fix an LED that is the wrong way round
  - Share one ground (GND) between several parts
concepts: [sequence, timing, output, ground, polarity]
safety:
  adult_help: false
  notes:
    - Power the micro:bit only from the USB cable or its own 2 × AA battery pack. Never use coin or button cells, and never mains electricity
    - Every LED needs its own resistor
starter_program: traffic-light
lab: lab-traffic-light
hardware: microbit
evidence:
  code: optional
  circuit: required
  notes: optional
assessment:
  - I can wire three LEDs to three pins with a resistor each
  - I can find an LED that is the wrong way round and fix it
  - I can change the timing of a sequence in my program
prerequisites: [p2-lab-06]
next: p2-lab-08
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A traffic light is a **sequence**: red, then green, then yellow, then red again, each for a set time. In South Africa traffic lights are often called **robots**.

Open the lab below. Red is on P0 and yellow on P1, each with a 220 Ω resistor. Their short legs go to the − rail, which is joined to GND. Green (P2) is missing.

Talk with a partner:

- Look at the starter program. In what order will the pins switch on? For how long?
- Look closely at the yellow LED. Is anything odd about it?

## Run

1. Open the starter program in the code editor, then open the lab here and run **Traffic light** in **micro:bit program**.
2. Watch the LEDs for 10 seconds. Which ones light? What does **What's happening** say about yellow?

## Investigate

1. An LED only lets current through one way: from the long leg (anode, +) to the short leg (cathode, −). Which leg of the yellow LED is joined to its resistor?
2. Why do all the short legs go to the same rail? Follow the path from P0 through red and back to GND.
3. Tap **Circuit diagram**. Find the three branches from the micro:bit to ground.

## Modify

1. Tap **Stop**. Choose the yellow LED and tap **Turn round**.
2. Add the green LED on P2: a 220 Ω resistor from row 5 to an empty row, the LED's long leg in that row, and a wire from its short leg to the − rail.
3. Run the program again. Do all three light in turn? Watch the **Challenge** box.
4. Change the program so green stays on for 5 seconds and yellow for 2.

## Make

Add a **pedestrian crossing**: a second program where button A turns the lights to red early, waits, and goes back to the normal sequence. Hand in your circuit and your program. Explain in your notes why the yellow light comes before red.

## Try at home

1. Next time you pass a traffic light (a robot), watch it together.
2. Ask your child: what is the order? How long does each light stay on?
3. Your child explains how a micro:bit program could do the same with three pins.

## Teacher notes

- **Timing**: 10 min predict, 10 min run and investigate, 20 min modify, 10 min make.
- **Big idea**: a program is a sequence of steps in time; each pin is an output. A shared ground (GND) completes every branch.
- **Polarity**: the yellow LED starts the wrong way round on purpose: it stays dark and the lab says so, but nothing breaks. Real LEDs behave the same at these voltages.
- **Sequence**: South African signals go red → green → amber (yellow) → red; there is no red-and-amber step.
