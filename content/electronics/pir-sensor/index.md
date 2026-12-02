---
id: pir-sensor
title: PIR motion sensor
family: senses
grades: [7, 8, 9]
card: "A PIR sensor notices a warm body moving in front of it, like a person or a dog. Security lights and burglar alarms use one. It tells the micro:bit yes or no."
history: "Passive infrared motion detectors began guarding homes and shops in the 1970s, switching on alarms and security lights."
picture_alt: "A small green board with a white dome on top (1), a person walking past (2), and three wires going to a micro:bit (3)."
stand_ins:
  - { item: "a learner who calls out \"moving!\" when someone walks past", note: "to act out the sensor" }
  - { item: "button A on the micro:bit", note: "press it to pretend something moved" }
real_part: "a 3 V PIR sensor module, such as the AM312"
voltage: "3 V"
learn_first: [microcontroller]
related: [motion-sensor, microcontroller, buzzer-speaker]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Senior Phase)"
    topic: "Table 2-9, Grade 7 extra parts: PIR motion sensor"
caps: [R.3, D.7]
safety:
  adult_help: false
  notes:
    - "Use a 3 V sensor powered from the micro:bit or a pack of 2 AA batteries"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Everything warm gives off invisible infrared light. Behind the white dome (1) is a sensor that sees it.
2. The dome splits the room into zones. When a warm body (2) moves from one zone to the next, the sensor notices the change.
3. It sends a signal down one of the three wires (3): on for "something moved", off for "all still".

## Try it

1. Make the micro:bit show a smiley when the sensor says "moved" and a blank screen when it is still.
2. Walk past slowly, then quickly, from near and far. When does it miss you?
3. Design a robot guard for a classroom door: what should it do when it sees someone?
