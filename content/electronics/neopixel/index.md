---
id: neopixel
title: NeoPixel RGB strip
family: muscles
grades: [9]
card: "A NeoPixel strip is a row of tiny lights that can each show any colour. One micro:bit pin controls them all, so a robot can show signals, patterns or a light show."
history: "Shuji Nakamura and others made the first bright blue LEDs in the early 1990s, making full-colour lights possible."
picture_alt: "A strip with eight small lights (1) in rainbow colours, one light picked out (2), and three wires (3) at one end."
stand_ins:
  - { item: "the micro:bit's own screen of 25 lights", note: "practise patterns before adding a strip" }
  - { item: "coloured cellophane over a torch", note: "mix red, green and blue light" }
real_part: "a short strip of 8 WS2812 (NeoPixel) LEDs"
voltage: "3–5 V"
learn_first: [led]
related: [led, battery-pack, microcontroller]
syllabus_links:
  - subject: "Coding and Robotics (CAPS, Senior Phase)"
    topic: "Table 2-9, Grade 9 extra parts: NeoPixel RGB strip"
caps: [R.3, D.7]
safety:
  adult_help: false
  notes:
    - "Up to 8 lights can run from the micro:bit; a longer strip needs its own pack of 3 AA batteries"
    - "Keep the brightness low and never stare into the lights"
lessons: []
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. Each light (1) holds a red, a green and a blue LED with a tiny chip.
2. The micro:bit sends one long message down the data wire. Each light (2) keeps its own part of the message and passes the rest on.
3. The three wires (3) are power, ground and data, so one pin can control the whole strip.

## Try it

1. Light the first pixel red, the second green and the third blue.
2. Make a dot of light run along the strip and back, like a scanner.
3. Design a light signal for a robot: which colours mean stop, turning and ready?
