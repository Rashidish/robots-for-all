---
id: relay
title: Relay
family: muscles
grades: [9]
card: "A relay is a switch that the micro:bit turns on and off. A small signal moves a switch inside, which can then run a battery-powered lamp, fan or motor."
history: "Joseph Henry built an early electrical relay in 1835. Telegraph lines used relays to pass messages over long distances."
picture_alt: "A blue relay module (1) with wires from a micro:bit (2), screw terminals (3) and a small lamp (4) powered by its own AA batteries."
stand_ins:
  - { item: "a learner who switches a torch on when the micro:bit shows a tick", note: "to act out the relay" }
real_part: "a single-channel 3 V relay module"
voltage: "3–6 V"
learn_first: [microcontroller, battery-safety]
related: [motor-driver, battery-pack, dc-motor]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Senior Phase)"
    topic: "Table 2-9, Grade 9 extra parts: single-channel relay"
caps: [R.3, D.7]
safety:
  adult_help: true
  notes:
    - "Never connect a relay to mains electricity or a plug: only battery-powered things of 6 V or less"
    - "An adult checks the wiring before the battery is connected"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Inside the relay module (1) is a small coil. When the micro:bit sends a signal on its wires (2), the coil becomes a magnet.
2. The magnet pulls a switch closed with a click, joining the two screw terminals (3).
3. The battery-powered lamp (4) now has a full circuit and lights up. When the signal stops, the switch springs open again.

## Try it

1. Make button A switch the relay on and button B switch it off. Listen for the click.
2. Use the relay to run a battery fan when the temperature sensor reads above a number you choose.
3. Why does the lamp have its own batteries instead of using the micro:bit's power?
