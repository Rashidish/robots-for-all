---
id: p2-lab-03
title: Two lights from one battery
phase: 2
grades: [6]
mechanism: circuit
history: "In 1879 Thomas Edison tested a light bulb that glowed for about 13 hours; soon whole streets were lit from one supply."
home_question: "If one light in a room breaks, why do the other lights stay on?"
electronics: [led, battery-pack, voltage-current, wires-connectors]
syllabus_links:
  - subject: Natural Sciences and Technology
    topic: Energy and change - circuits with more than one part; circuit diagrams with symbols (Grade 6 Term 3; to confirm against CAPS)
duration_minutes: 50
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab, qty: 1 }
  - { item: "real parts (optional): 3 × AA battery holder, 2 LEDs, 2 × 220 Ω resistors, breadboard, jumper wires", qty: 1, substitute: the on-screen lab only }
outcomes:
  - Build two LEDs in parallel, each with its own resistor
  - Compare series and parallel circuits by testing them
  - Use the meter to measure volts across each LED
concepts: [series, parallel, branch, volts, circuit diagram]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in a holder. Never use coin or button cells, and never mains electricity
    - Every LED needs a resistor in its path, on screen and with real parts
lab: lab-two-lights
hardware: none
evidence:
  circuit: required
  notes: optional
assessment:
  - I can build two LEDs that both light from one battery pack
  - I can explain the difference between series and parallel
  - I can say what happens to the other LED when one is removed, in series and in parallel
prerequisites: [p2-lab-01]
next: p2-lab-04
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Open the lab below. One LED is lit through a 220 Ω resistor. You want a second LED from the same battery pack.

Talk with a partner:

- You could put the second LED **after** the first one, in one loop (**series**). Or give it its **own path** (**parallel**). Which will be brighter?
- If one LED is removed, what happens to the other one in each case?

## Run

1. Look at the **Challenge** box: it wants two LEDs lit, safe and under 20 mA each.
2. Tap **Meter**, then tap the LED. Write down its current and the volts across it.

## Investigate

1. **Series first**: put a second LED on the board so that current must go through the first LED, then the second. Is it lit? How much current now? (Two red LEDs need about 3.6 V together, and the resistor takes some too.)
2. **Undo** back to one LED.
3. **Parallel**: put a second resistor and LED in their own rows, then wire them to the + and − rails, like the first. Look at the current through each LED.
4. Tap **Circuit diagram**. How can you see the difference between series and parallel in the diagram?

## Modify

1. Make the parallel circuit and meet every check in the **Challenge** box.
2. Remove one LED. What happens to the other one? Now try that in series.
3. Make one LED green and one red. Are they equally bright? Use the meter to find out why.

## Make

Design **landing lights** for a cardboard helipad: four LEDs that all light from one battery pack, and stay lit if one breaks. Plan it as a circuit diagram first. Check every LED is under 20 mA. Save it, print the wiring if you have real parts, and hand it in.

## Try at home

1. Count the lights in one room at home. Switch one off (or think about a broken bulb).
2. Ask your child: why do the others stay on?
3. Your child explains that each light has its own path to the supply (parallel), like the LEDs in the lab.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 20 min investigate and modify, 10 min make.
- **Big idea**: in **series** there is one path and the voltage is shared, so each part gets less; in **parallel** each branch gets the full voltage and works on its own.
- **Expect**: two red LEDs in series on 4.5 V with 220 Ω are dim (about 4 mA); in parallel each has about 12 mA. Real LEDs vary a little.
- **Wiring at home**: houses are wired in parallel. Never let learners open sockets or plugs: mains electricity can kill.
