---
id: microcontroller
title: Microcontroller
family: brain
grades: [4, 5, 6, 7, 8, 9]
card: A microcontroller is a tiny computer on one chip. It checks its inputs, decides what to do and switches its outputs, over and over, very fast. It is the brain of most small robots.
history: "In 1971 Intel made the 4004, the first computer processor on one chip. Microcontrollers, with memory on the same chip, followed soon after."
picture_alt: "A small green circuit board. In the middle is a black square chip with legs (1). A row of metal pins runs along the bottom edge (2), and a USB socket is at the top (3)."
stand_ins:
  - { item: the on-screen micro:bit in the code editor, note: free and works on any phone }
  - { item: "you, following a list of instructions on a card", note: "a person can act out a program" }
real_part: a BBC micro:bit, Arduino, ESP32 or Raspberry Pi Pico board
lessons: [p2-mcu-01, p2-lab-06]
learn_first: []
related: [button, led, buzzer-speaker, battery-pack]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: RS.4.1 Microcontrollers - input, process and output (2021 draft, to confirm)
caps: [RS.4.1]
boards:
  - { id: microbit, name: BBC micro:bit, good_for: "Learning to code: buttons, lights, sensors and a buzzer are already on the board", wireless: [radio, Bluetooth], power: "3 V (2 × AA) or USB", price_zar: "300–450", lessons: [p2-mcu-01] }
  - { id: arduino, name: Arduino Uno or Nano, good_for: "Robots with many motors and sensors wired in; a big community and many examples", wireless: [], power: "USB, or 5 V from a battery pack", price_zar: "100–350", lessons: [] }
  - { id: esp32, name: ESP32, good_for: "Projects that send readings over Wi-Fi to a phone or the internet", wireless: [Wi-Fi, Bluetooth], power: "USB, or 3 V from a battery pack", price_zar: "90–200", lessons: [] }
  - { id: pico, name: Raspberry Pi Pico, good_for: "Cheap projects in MicroPython; the W model adds Wi-Fi", wireless: [], power: "USB, or 3 V from a battery pack", price_zar: "80–150", lessons: [] }
safety:
  adult_help: false
  notes:
    - Power a board only from its USB cable or a battery pack of 2 to 4 AA batteries. Never use coin or button cells
    - Keep the board dry, and away from metal things that could touch its pins
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. The **chip** (1) is the microcontroller: a tiny computer that runs one program over and over.
2. It reads its **inputs** (buttons and sensors), **processes** them (decides what to do) and switches its **outputs** (lights, buzzers and motors). That loop is **input → process → output**.
3. The **pins** (2) connect the chip to other parts. The **USB socket** (3) is how your program gets onto the board.

### Computer or microcontroller?

A **Raspberry Pi** (not the Pico) is a whole **computer**: it runs an operating system, has a screen and keyboard, and needs a strong power supply that an adult plugs in. A **microcontroller** runs one program from a battery the moment it switches on. Most small robots use a microcontroller.

## Try it

1. Open the code editor and press button A on the on-screen micro:bit. Which part was the input? Which was the output?
2. Play "robot brain" with a partner: one person is the microcontroller and follows a card that says "If I clap, wave. If I stamp, sit." The other is the inputs.
