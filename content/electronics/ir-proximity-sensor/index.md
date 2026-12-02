---
id: ir-proximity-sensor
title: IR proximity sensor
family: senses
grades: [9]
card: "An IR proximity sensor shines invisible infrared light and watches for it bouncing back. When something is close, the light returns, so a robot knows to stop or turn."
history: "William Herschel discovered infrared light in 1800 by putting a thermometer just past the red end of sunlight's rainbow."
picture_alt: "A small blue board with a clear light (1) and a dark light catcher (2) facing a wall (3); dashed lines show light going out and bouncing back."
stand_ins:
  - { item: "a torch and a mirror", note: "see light bounce back from something close" }
real_part: "an IR obstacle avoidance sensor module"
voltage: "3–5 V"
learn_first: [light-sensor]
related: [distance-sensor, light-sensor, dc-motor]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Senior Phase)"
    topic: "Table 2-9, Grade 9 extra parts: IR proximity sensor"
caps: [R.3, D.7]
safety:
  adult_help: false
  notes:
    - "Power it from the micro:bit or a pack of 2 AA batteries; infrared light is invisible but harmless at this strength"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. One part (1) is an LED that shines infrared light, which our eyes can't see.
2. The dark part (2) is a light catcher. If the light bounces back from a wall (3), it catches it.
3. The sensor tells the micro:bit "something close" or "nothing there". Most have a small screw to set how close.

## Try it

1. Make the micro:bit show an arrow when your hand is near and a dot when it isn't.
2. Test a white page, a black page and a mirror. Which does it see from furthest away? Why?
3. Compare it with the ultrasonic distance sensor: when would you choose each one?
