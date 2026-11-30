---
id: distance-sensor
title: Distance sensor
family: senses
grades: [6, 7, 8, 9]
card: "An ultrasonic distance sensor sends out a sound too high for us to hear and times its echo. A short time means something is close, so a robot can stop before it bumps into it."
history: "Bats find their way by echoes. People first measured distance with sound echoes, called sonar, during the First World War."
picture_alt: "A distance sensor with two round \"eyes\" (1): one sends a sound out (2) and the other hears the echo bouncing back from a wall (3)."
stand_ins:
  - { item: "clapping in a big hall and listening for the echo", note: "the same idea with your ears" }
real_part: "an HC-SR04 or a 3 V ultrasonic sensor"
lessons: []
learn_first: [microcontroller]
related: [microcontroller, dc-motor]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Use a 3 V sensor with a micro:bit, or ask an adult to check the wiring: some sensors need 5 V on their pins"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. One round part (1) is a tiny speaker that sends a very high sound (2). The other is a tiny microphone.
2. The sound bounces off a wall (3) and comes back. The microcontroller times how long it took.
3. Sound travels about 34 cm in a thousandth of a second, so the time tells the distance.

## Try it

1. Stand far from a wall and clap. Walk closer and clap again. When does the echo come back faster?
2. On a robot: what should it do when the distance is less than 10 cm?
