---
id: light-sensor
title: Light sensor
family: senses
grades: [4, 5, 6, 7, 8, 9]
card: "A light sensor measures how bright it is. The micro:bit's own LEDs can sense light, and a line-following robot shines light at the floor and measures what bounces back."
history: "In 1873 Willoughby Smith found that selenium lets electricity through more easily in light: the start of light sensors."
picture_alt: "A small board with a light sensor on it (1) facing up at a sun (2). Below, a second sensor shines light at a black line on the floor (3) and catches what bounces back."
stand_ins:
  - { item: "the micro:bit's LED display, which can measure light", note: "no extra part" }
real_part: "a light-dependent resistor (LDR) or a line-following sensor"
lessons: [p2-light-01, p2-lab-05, p2-lab-09]
learn_first: [microcontroller]
related: [led, microcontroller]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Never point a torch or laser into anyone's eyes while testing"
    - "Only connect a sensor to a micro:bit or a battery pack of 2 to 4 AA batteries"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Light falls on the sensor (1). More light from the sun (2) gives a bigger number; in the dark the number is small.
2. The microcontroller reads the number and decides, for example to switch on a night light.
3. A line sensor (3) shines light at the floor. White bounces lots of light back, black bounces little, so the robot can tell where the line is.

## Try it

1. Show the light level on the micro:bit. Cover it with your hand. What happens to the number?
2. Hold a white page, then a black page, under a torch near the sensor. Which gives the bigger number?
