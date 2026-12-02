---
id: water-pump
title: Water pump
family: muscles
grades: [8, 9]
card: "A small water pump has a motor that spins and pushes water up a pipe. With a micro:bit and a moisture sensor, it can water a plant by itself."
history: "Around 250 BC Archimedes is said to have described a turning screw that lifts water. Some pumps still use the idea."
picture_alt: "A small pump (1) in a container of water, a pipe (2) going up and over to a plant pot (3), and wires (4) going to a separate battery pack."
stand_ins:
  - { item: "a plastic bottle with a hole in the lid", note: "squeeze it to act out the pump" }
real_part: "a 3–6 V mini submersible DC water pump"
voltage: "3–6 V"
learn_first: [dc-motor, motor-driver]
related: [moisture-sensor, dc-motor, motor-driver]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Senior Phase)"
    topic: "Table 2-9, Grade 8 extra parts: DC water pump"
caps: [R.3, D.7]
safety:
  adult_help: true
  notes:
    - "Run the pump from its own battery pack through a motor driver or relay, never straight from a micro:bit pin"
    - "Keep the micro:bit and batteries dry, on a tray away from the water; dry your hands first"
    - "Only clean water in a plastic container; never run the pump dry"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. The pump (1) sits under the water. Inside, a small motor spins a fan that pushes water out.
2. The water goes up the pipe (2) and pours into the plant pot (3).
3. The wires (4) go to a battery pack through a motor driver, so the micro:bit only says when to start and stop.

## Try it

1. Make button A run the pump for 2 seconds. Measure how much water comes out.
2. How long must it run to fill a cup? Use that to plan a watering time.
3. Join it with the soil moisture sensor: water only when the soil is too dry.
