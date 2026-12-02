---
id: moisture-sensor
title: Soil moisture sensor
family: senses
grades: [7, 8, 9]
card: "A soil moisture sensor has two legs that you push into soil. Wet soil lets more electricity through than dry soil, so the micro:bit can tell when a plant needs water."
history: "In 1940 George Bouyoucos buried small gypsum blocks in soil to measure how wet it was using electricity."
picture_alt: "A fork-shaped sensor (1) pushed into soil with drops of water (2), and wires (3) going up to a micro:bit."
stand_ins:
  - { item: "two nails or paper clips in the soil, joined by crocodile leads to the micro:bit", note: "read the pin as a number" }
real_part: "a capacitive soil moisture sensor module"
voltage: "3 V"
learn_first: [microcontroller]
related: [water-pump, temperature-sensor, wires-connectors]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Senior Phase)"
    topic: "Table 2-9, Grade 7 extra parts: moisture sensor"
caps: [R.3, D.7]
safety:
  adult_help: false
  notes:
    - "Only the sensor's legs go in the soil; keep the micro:bit and batteries dry and away from the pot"
    - "Wash your hands after touching soil"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. The sensor's two legs (1) go into the soil.
2. Water (2) helps electricity pass between the legs, so wet soil gives a different reading from dry soil.
3. The wires (3) carry the reading to a micro:bit pin, which reads it as a number.

## Try it

1. Show the number on the micro:bit's screen in dry soil, then after watering. Write both down.
2. Choose a number for "too dry" and make the micro:bit show a sad face below it.
3. Plan a plant helper that waters a pot by itself, using the water pump topic.
