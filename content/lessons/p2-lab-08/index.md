---
id: p2-lab-08
title: A button on a pin
phase: 2
grades: [8]
mechanism: switch
history: "In the 1960s logic chips such as the 7400 series began reading every input as high (1) or low (0), like a micro:bit pin."
home_question: "How does a machine know when you press its button?"
electronics: [microcontroller, button, breakout-board, led]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Robotics - digital inputs and outputs; decisions with if-then-else (Grade 8; to confirm against CAPS)
duration_minutes: 50
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab and code editor, qty: 1 }
  - { item: "real parts (optional): micro:bit with an edge-connector breakout, push button, 10 kΩ and 220 Ω resistors, LED, breadboard, jumper wires", qty: 1, part: microbit, substitute: the on-screen lab only }
outcomes:
  - Read a push button on a pin as a digital input (1 or 0)
  - Explain why an input needs a pull-down resistor
  - Use an if-then-else to control an output from an input
concepts: [digital input, high, low, pull-down resistor, floating pin, if-then-else]
safety:
  adult_help: false
  notes:
    - Power the micro:bit only from the USB cable or its own 2 × AA battery pack. Never use coin or button cells, and never mains electricity
    - Never join 3V straight to GND or to a pin the program switches on
starter_program: button-light
lab: lab-button-input
hardware: microbit
evidence:
  code: optional
  circuit: required
  notes: optional
assessment:
  - I can wire a button so that a pin reads 1 when it is pressed
  - I can explain what a pull-down resistor does
  - I can write an if-then-else that lights an LED while a button is pressed
prerequisites: [p2-lab-06]
next: p2-lab-09
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A pin can also be an **input**: the program **reads** it. Above about 1.5 V it reads **1** (high); near 0 V it reads **0** (low).

Open the lab below. An LED with its resistor is on P0, as in *The micro:bit lights an LED*. A push button has one leg joined to 3V; its other leg (row 4) isn't joined to anything yet.

Talk with a partner:

- The starter program reads P1. When will it light the LED?
- What should P1 read when the button is **not** pressed? What could go wrong?

## Run

1. Open the starter program in the code editor, then open the lab here and run **Button light**.
2. Choose the button and press it. Does the LED light? Why not?

## Investigate

1. Follow the path from 3V through the button. Where does it need to go for P1 to read 1?
2. When the button is up, P1 is joined to nothing. A real pin then **floats**: it can read 1 or 0 at random, picked up from your hand or nearby wires.
3. A **pull-down resistor** (10 kΩ) from P1 to GND gently pulls the pin to 0 when the button is up. When the button is pressed, 3V wins: the big resistor lets only 0.3 mA through.

## Modify

1. Tap **Stop**. Wire the button's free leg (row 4, on the right-hand side) to P1 (row 4, left-hand side).
2. Put a 10 kΩ **Resistor** from P1's row to GND's row (on the right-hand side, with a wire across from row 2).
3. Run the program. Press and release the button. Watch the **Challenge** box while you hold it down.
4. Tap **Meter** and measure the volts on P1 with the button up and down.
5. Change the program so the LED is **on** until you press the button.

## Make

Make a **reaction timer**: the LED comes on after a random wait, and the learner must press the button as fast as possible. Show the time in milliseconds on the micro:bit's display. Hand in your circuit and program, and write in your notes what the pull-down does.

## Try at home

1. Count the buttons in your kitchen or on a remote control.
2. Ask your child: how does the machine know which button you pressed?
3. Your child explains that each button makes a pin read 1 or 0, and the program decides what to do.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 20 min investigate and modify, 10 min make.
- **Big idea**: inputs are read as numbers (1 or 0); the program turns an input into an output with a decision.
- **Floating pins**: the lab reads an unconnected pin as 0, so the floating problem shows only on real boards. That is why the lesson adds the pull-down before testing.
- **The micro:bit's own buttons** A and B already have resistors built in; this lesson wires an extra one, as on a robot's bumper.
