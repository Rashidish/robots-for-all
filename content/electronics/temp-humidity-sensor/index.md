---
id: temp-humidity-sensor
title: Temperature and humidity sensor
family: senses
grades: [6, 7, 8, 9]
card: "This small sensor measures two things: how warm the air is and how much water vapour is in it, called humidity. Weather stations and greenhouses use both."
history: "In 1783 Horace-Bénédict de Saussure made a humidity meter using a human hair, which grows longer in damp air."
picture_alt: "A small blue sensor with a grid of holes (1), water droplets for damp air (2) and a thermometer (3) for comparing."
stand_ins:
  - { item: "the micro:bit's own temperature reading and a wet cloth", note: "feel how damp air changes, without a reading" }
real_part: "a DHT11 or DHT22 sensor module"
voltage: "3 V"
learn_first: [temperature-sensor]
related: [temperature-sensor, moisture-sensor, radio-bluetooth]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Intermediate and Senior Phase)"
    topic: "Input sensors: temperature and humidity (Grade 6, 2021 draft); Table 2-9, Grade 8 extra parts"
caps: [RS.6.1, RS.6.2, R.3, D.7]
safety:
  adult_help: false
  notes:
    - "Power it from the micro:bit or a pack of 2 AA batteries; breathe on it gently to test it, never wet it"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Through the holes (1), air reaches two tiny parts inside: one feels warmth and one soaks up water vapour.
2. Damp air (2) changes the second part, so the sensor can tell humid air from dry air.
3. The sensor sends both numbers to the micro:bit. Check the temperature against a thermometer (3).

## Try it

1. Show the temperature, then the humidity, on the micro:bit's screen.
2. Breathe gently on the sensor. Which number changes more?
3. Take readings inside and outside the classroom at the same time each day for a week, and graph them.
