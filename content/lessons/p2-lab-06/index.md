---
id: p2-lab-06
title: The micro:bit lights an LED
phase: 2
grades: [7]
mechanism: circuit
history: "The first microcontroller on one chip, the TMS1000, went on sale in 1974. It was used in toys and calculators."
home_question: "What does a microcontroller in a machine at home decide for us?"
electronics: [microcontroller, breakout-board, led, voltage-current]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Robotics - a microcontroller's output pins control a circuit (Grade 7; to confirm against CAPS)
  - subject: Natural Sciences
    topic: Energy and change - current, resistance and series circuits (Grade 7-9; to confirm against CAPS)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab and code editor, qty: 1 }
  - { item: "real parts (optional): micro:bit with an edge-connector breakout, red LED, 220 Ω resistor, breadboard, jumper wires", qty: 1, part: microbit, substitute: the on-screen lab only }
outcomes:
  - Use a program to switch a micro:bit pin on and off
  - Explain why a pin can only give a small current, and protect it with a resistor
  - Work out the current through an LED with Ohm's law and check it with the meter
concepts: [microcontroller, output pin, 3 volts, current limit, resistor, Ohm's law]
safety:
  adult_help: false
  notes:
    - Power the micro:bit only from the USB cable or its own 2 × AA battery pack. Never use coin or button cells, and never mains electricity
    - A micro:bit pin gives only a few milliamps. On the real board, always put a resistor in line with an LED
starter_program: microbit-led
lab: lab-microbit-led
hardware: microbit
evidence:
  code: optional
  circuit: required
  notes: optional
assessment:
  - I can make a program switch a pin on and off
  - I can explain why the LED needs a resistor when a pin drives it
  - I can work out the current through the LED with V = I × R
  - I can make the LED blink from my program
prerequisites: [p2-mcu-01, p2-lab-01]
next: p2-lab-07
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A **microcontroller** like the micro:bit is a small computer that controls a circuit. Each **pin** (P0, P1, P2) can be switched **on** (3 V) or **off** (0 V) by a program.

Open the lab below. The micro:bit sits on the breadboard on its breakout: 3V, GND, P0, P1 and P2, one pin per row. A wire goes from P0 to a red LED, and the LED goes back to GND.

Talk with a partner:

- What will happen when the program switches P0 on?
- In *Light an LED safely* the LED needed a resistor. Does it need one here? Why?

## Run

1. Open the starter program in the code editor. It switches P0 on when the micro:bit starts. It is now in **My programs** on this phone.
2. Come back to this lesson and open the lab. In **micro:bit program**, choose **LED on P0** and tap **Run**.
3. Look at **What's happening**. What does it say about the pin?

## Investigate

1. A micro:bit pin can safely give about **10 mA**. The lab's pin has about 50 Ω inside it, and the red LED needs about 1.8 V to light.
2. Work it out: the volts left over are 3 V − 1.8 V = 1.2 V. With only 50 Ω (plus the LED's own 15 Ω), the current is 1.2 V ÷ 65 Ω ≈ 18 mA. Is that safe for the pin?
3. Tap **Meter**, then the LED. Does the meter agree with your sum?

## Modify

1. Tap **Stop**. Remove the wire from P0 (row 3) to the LED.
2. Put a **Resistor** (220 Ω) with one leg in P0's row (row 3), and wire its other leg to the LED's long leg. Run the program again.
3. Work out the current with 220 Ω added, then check it with the meter. Watch the **Challenge** box.
4. In the code editor, change the program so the LED **blinks**: on, pause 500 ms, off, pause 500 ms, forever. Run it in the lab. (The Challenge ticks while the LED is on.)

## Make

Make an **SOS signal**: three short flashes, three long flashes, three short flashes, then a pause. Save the circuit in **My circuits** and hand it in with your program. If you have a real micro:bit, build it from **Print wiring** and flash the program.

## Try at home

1. Find a machine at home with a small light that blinks or changes: a microwave, a router, a washing machine.
2. Ask your child: what is the microcontroller inside deciding?
3. Your child explains why the LED in the lab needed a resistor to keep the micro:bit safe.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate and modify, 10 min make.
- **Big idea**: a program controls the real world through pins. A pin is a weak source (a few mA): it switches things, it doesn't power them. Big loads need a driver (*Drive a motor with a motor driver*).
- **Numbers**: the lab's micro:bit pin is 3 V through 50 Ω and overloads above 10 mA. Real micro:bits differ a little; the rule "always a resistor with an LED" holds.
- **Workflow**: the starter program opens in the code editor as a new program; the lab's **micro:bit program** list shows every program saved on the phone.
