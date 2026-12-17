---
id: p2-lab-01
title: Light an LED safely
phase: 2
grades: [4, 5]
mechanism: circuit
history: "Nick Holonyak made the first LED that gives visible red light in 1962."
home_question: "Why does an LED need a resistor with it?"
electronics: [led, battery-pack, voltage-current]
syllabus_links:
  - subject: Natural Sciences and Technology
    topic: Energy and change - a complete circuit needs a source of energy, a path and a part that uses the energy (Grade 6 Term 3; to confirm against CAPS)
  - subject: Natural Sciences and Technology
    topic: Energy and electricity - cells and batteries store energy (Grade 5 Term 3; to confirm against CAPS)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab, qty: 1 }
  - { item: "real parts (optional): 3 × AA battery holder, red LED, 220 Ω resistor, breadboard, jumper wires", qty: 1, substitute: the on-screen lab only }
outcomes:
  - Build a complete circuit with a battery pack, an LED and a resistor
  - Explain that too much current burns out an LED, and that a resistor limits the current
  - Read the current through a part with the lab's meter
concepts: [circuit, current, LED, resistor, milliamp, burn out]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in a holder. Never use coin or button cells, and never mains electricity
    - Burning out parts happens only on screen. With real parts, always put the resistor in before you connect the battery
lab: lab-first-light
lab_view: board
hardware: none
evidence:
  circuit: required
  notes: optional
assessment:
  - I can build a complete circuit that lights an LED
  - I can explain why the LED burnt out without a resistor
  - I can measure the current through the LED with the meter
  - I can say which way round an LED must go
prerequisites: [p2-labbasics-01]
next: p2-lab-02
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

An **LED** (light-emitting diode) is a small light that uses very little electricity. It has a long leg (**+**, the anode) and a short leg (**−**, the cathode). Current flows through it one way only.

Open the lab below (**Open the lab here**). The circuit has a battery pack of 3 AA cells (4.5 V) and a red LED joined straight to it with two wires. There is nothing else.

Talk with a partner:

- Will the LED light up? Will it be bright?
- Is there anything missing from this circuit?

## Run

1. Look at **What's happening** under the board. What does it say about the LED?
2. Tap **Circuit diagram** to see the same circuit as symbols, then **Breadboard** to go back.
3. Was your prediction right?

## Investigate

1. Tap **Meter** to switch it on, then tap the LED in **In your circuit**. How many **milliamps (mA)** go through it? An LED glows fully at about 20 mA and burns out above about 30 mA.
2. Tap **Undo** until the LED is whole again. Why is the battery pushing so much current through it?
3. A **resistor** slows the current down. The bigger its number of **ohms (Ω)**, the less current flows.

## Modify

1. Tap **Choose**, tap the wire from the + rail, and remove it.
2. Put a **Resistor** (220 Ω) on the board so that one leg is in the row of the LED's long leg, and wire its other leg to the + rail.
3. Watch the **Challenge** box. Every check gets a tick when the LED is lit, safe and under 20 mA.
4. Try other resistors: 100 Ω, 1 000 Ω, 10 000 Ω. Write the current for each in a table. Which is too bright, which is too dim?

   | Resistor | Current (mA) | How bright? |
   |---|---|---|
   | 100 Ω | | |
   | 220 Ω | | |
   | 1 000 Ω | | |

5. Turn the LED round (**Choose**, the LED, **Turn round**). What happens? Why?

## Make

Design a **torch** for a dark cupboard: a battery pack, a resistor and two different coloured LEDs. Choose resistors so that both LEDs are bright but safe (at most 20 mA each). Save it in **My circuits** and hand it in. If you have real parts, build it from **Print wiring** with an adult nearby.

## Try at home

1. Find three things at home that have a small light that shows it is on: a charger, a TV, a kettle.
2. Ask your child: is that light an LED? (It almost always is.)
3. Talk about it: the LED needs only a little current. A resistor inside the device keeps the current small so the LED lasts for years.
4. Your child explains what happened in the lab when the LED had no resistor.

## Teacher notes

- **Timing**: 10 min predict, 10 min run and investigate, 15 min modify, 10 min make and share.
- **Big idea**: a circuit needs an energy source, a complete path and a part that uses the energy. A resistor **limits the current**: more ohms, less current.
- **Safe failure**: the burnt LED is on screen only. With real parts a red LED straight on 4.5 V will usually burn out at once; that is why the lesson does it on screen first. Never use coin cells: they can burn a child's throat if swallowed.
- **Hand-in**: learners hand in their circuit from this lesson's lab (or from My circuits). You can open it in the lab from your class's hand-ins.
- **Language**: use "current" for how much electricity flows and "voltage" for how hard the battery pushes. Volts and ohms come again in later lessons.
