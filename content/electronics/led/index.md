---
id: led
title: LED (light)
family: muscles
grades: [4, 5, 6, 7, 8, 9]
card: An LED is a small light that turns electricity into light without getting hot. It only works one way round, and a robot uses it to show what it is doing.
history: "Nick Holonyak made the first red LED in 1962. Blue LEDs came in the 1990s and won a Nobel Prize in 2014."
picture_alt: "A red LED: a round-topped plastic dome (1) with two metal legs. The longer leg is marked plus (2) and the shorter leg is marked minus (3). Short lines show light coming out of the top."
stand_ins:
  - { item: the 25 LEDs on the micro:bit, note: already on the board }
  - { item: a torch from a phone, note: "to act out a light turning on and off" }
real_part: a 5 mm LED with a resistor
lessons: [p2-display-01, p2-lab-01, p2-lab-06]
learn_first: [microcontroller]
related: [buzzer-speaker]
lab: led-resistor # the starting circuit in the lab on this page (content/circuits)
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: RS.4.1 LED output (2021 draft, to confirm)
caps: [RS.4.1]
safety:
  adult_help: false
  notes:
    - Never look straight into a very bright LED
    - A loose LED always needs a resistor and a battery pack of 2 to 4 AA batteries. Never mains, never coin cells
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Electricity goes in at the **long leg** (2, plus) and out at the **short leg** (3, minus).
2. Inside the **dome** (1), a tiny crystal glows when the current flows. Turned the wrong way round, nothing happens.
3. A microcontroller switches the LED on and off very fast. On the micro:bit, 25 LEDs in a grid make pictures and letters.

## Try it

1. Make the micro:bit show a heart, then make it blink with pauses.
2. Make the pause very short (20). What do your eyes see now?
