---
id: p2-lab-04
title: A fan with a switch
phase: 2
grades: [5, 6]
mechanism: motor
history: "Michael Faraday showed the first electric motor in 1821: a wire that spun round a magnet when current flowed."
home_question: "What turns electricity into movement in a fan?"
electronics: [dc-motor, switch-fuse, battery-pack]
interests: [home]
syllabus_links:
  - subject: Natural Sciences and Technology
    topic: Energy and change - electrical energy changed to movement; a switch controls a circuit (Grade 6 Term 3; to confirm against CAPS)
  - subject: Natural Sciences and Technology
    topic: Energy and movement - energy makes things move (Grade 5 Term 3; to confirm against CAPS)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab, qty: 1 }
  - { item: "real parts (optional): 2 × AA battery holder, small hobby motor, slide switch, jumper wires, a card fan blade", qty: 1, part: hobby-motor, substitute: the on-screen lab only }
outcomes:
  - Use a switch to turn a motor on and off
  - Explain that the motor changes electrical energy into movement
  - Reverse a motor by swapping its wires
concepts: [motor, switch, energy, movement, reverse]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in a holder. Never use coin or button cells, and never mains electricity
    - Keep fingers and hair away from a spinning blade on a real motor. Use soft card for the blade
lab: lab-fan
hardware: none
evidence:
  circuit: required
  notes: optional
assessment:
  - I can build a circuit where a switch turns a motor on and off
  - I can explain what energy change happens in a motor
  - I can make the motor turn the other way
prerequisites: [p2-lab-02]
next: p2-lab-05
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A **motor** turns electrical energy into movement. Open the lab below: a small motor is joined straight to a battery pack of 2 AA cells (3 V).

Talk with a partner:

- Is this a good fan? How would you switch it off?
- What do you think happens if you swap the motor's two wires?

## Run

1. Look at the motor on the board and in **In your circuit**. Is it turning? Which way?
2. Look at the **Challenge** box. Which check is not met yet?

## Investigate

1. A **switch** stays the way you leave it: on (closed) or off (open). A push button only works while you press it.
2. Swap the motor's wires: wire the + rail to the motor's other leg, and the first leg to the − rail. Which way does it turn now?
3. Tap **Meter**, then the motor. How much current does it take? Compare it with the LED in *Light an LED safely*. Which part needs more?

## Modify

1. Remove the wire from the + rail to the motor.
2. Put a **Switch** on the board. Wire the + rail to one leg of the switch, and its other leg to the motor.
3. Tap the switch (**Choose**), then switch it on and off. Watch the **Challenge** box.
4. Change the battery pack to 1 cell (1.5 V), then 4 cells (6 V). How does the speed change?

## Make

Design a **desk fan with two speeds**: a switch for on and off, and a way to make it slower. (Hint: a resistor in line takes some of the voltage.) Test both speeds and hand in your circuit. If you build it for real, use a card blade and keep it away from faces.

## Try at home

1. Find things at home with a motor in them: a fan, a hairdryer, a blender, a toy car.
2. Ask your child: what makes it move? Where is the switch?
3. Talk about safety: only use these with an adult, and never open them.

## Teacher notes

- **Timing**: 10 min predict, 10 min run and investigate, 15 min modify, 10 min make.
- **Big idea**: energy changes form: chemical energy in the cells, electrical energy in the wires, movement (kinetic) energy in the motor, plus some heat and sound.
- **Reversing**: swapping the wires reverses the current, so the motor turns the other way. Robots use this to drive backwards (the motor driver lessons).
- **Speed**: more cells, more voltage, faster. A resistor in line slows the motor but wastes energy as heat; the robot uses a motor driver instead.
