---
id: talking-parts
title: How parts talk
family: nerves
grades: [7, 8, 9]
card: "Parts in a robot talk by sending ones and zeros down wires, like Morse code. Different \"languages\" (I2C, UART, CAN, EtherCAT) suit different jobs, from one sensor to a whole robot body."
history: "Morse code, first sent along a telegraph line in 1844, used short and long pulses: parts still talk in pulses today."
picture_alt: "A microcontroller (1) joined by two wires (2) to three sensors in a row (3), with pulses of ones and zeros drawn along the wires."
stand_ins:
  - { item: "a game of \"telephone\" where each person passes on a coded message" }
real_part: "I2C, UART (serial), CAN and EtherCAT connections"
lessons: []
learn_first: [wires-connectors]
related: [wires-connectors, radio-bluetooth]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: false
  notes:
    - "Only connect boards that share the same voltage; ask an adult to check before switching on"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. The microcontroller (1) sends a message as fast on-off pulses: ones and zeros.
2. On I2C, two wires (2) carry messages to many parts (3); each part has its own address, like a house number.
3. Big robots use CAN or EtherCAT: fast, strong networks that join every joint, like the nerves in your body.

## Try it

1. Send a message to a partner with a torch: long flash for 1, short for 0. Agree on a code first.
2. Why does each sensor on a shared wire need its own address?
