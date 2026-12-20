---
id: p2-mcu-02
title: 'Meet your board: the micro:bit, front and back'
phase: 2
grades: [4, 5, 6, 7]
mechanism: microcontroller
history: "The BBC gave a micro:bit to every Year 7 child in the UK in 2016, about a million boards."
electronics: [microcontroller, led, button, light-sensor, motion-sensor, speaker, microphone, radio-bluetooth, breakout-board, motor-driver]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: RS.4.1 Microcontrollers - input, process and output; a block programming interface; LED and buzzer output (Grade 4 Term 1; 2021 draft, to confirm)
duration_minutes: 30
cost_estimate_zar: 0
parts:
  - { item: BBC micro:bit V2 in its bag (optional), qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Find the main parts on the front and back of the micro:bit and say what each does
  - Say which edge pins take crocodile clips, and why some pins are shared
  - Say why a motor plugs into a motor board and never straight into a pin
concepts: [LED grid, button, touch logo, processor, accelerometer, compass, edge connector, pin, extension board, I2C]
safety:
  adult_help: false
  notes:
    - Do Board care first. Touch metal before you pick up the board, and hold it by the edges
    - The micro:bit runs on 3 V with a small current on each pin. Never connect a motor, a mains plug or a coin or button cell to it
hardware: microbit
assessment:
  - I can point to the LED grid, buttons A and B, the touch logo and the microphone light
  - I can find the processor, the motion sensor, the speaker and the USB and battery sockets on the back
  - I can name the big pins for crocodile clips
  - I can say why a motor needs a motor board
checks:
  - q: Which part knows the board is being shaken?
    choices: [The speaker, The motion sensor, Button A]
    answer: 1
  - q: Which pins are big enough for crocodile clips?
    choices: ['P0, P1, P2, 3V and GND', Every pin, Only the small pins]
    answer: 0
  - q: Why does the motor plug into the motor board and not the micro:bit?
    choices: [The pins only give a small current, The motor is too heavy, The micro:bit has no pins]
    answer: 0
prerequisites: [p2-mcu-01]
next: p2-display-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

*Microcontroller basics* showed that the micro:bit is a robot's brain: it takes **inputs**, **processes** them and makes **outputs**. Now look closely at the board itself.

With a partner, guess: how many different parts can you find on the **front**? How many on the **back**? Which of them are inputs and which are outputs?

## Run

Touch metal first, then take the board out of its bag and hold it by the edges. Find each part and tick it on paper. No board? Use the [micro:bit board map](/electronics/#map-microbit-board): tap a part to read what it does.

**Front**

1. The **5 × 5 LED grid**: 25 tiny lights that show pictures and words. It can also sense how bright the room is.
2. **Button A** and **button B**: inputs you press.
3. The **touch logo** at the top: an input you touch.
4. The **microphone light**: a tiny light that shows when the microphone is listening.

**Back** (turn the board over gently)

5. The **processor**: the brain chip that runs your program. A **temperature sensor** is inside it.
6. The **motion sensor**: an accelerometer that feels shaking and tilting, and a compass that finds north.
7. The **speaker** and the **microphone**.
8. The **USB socket** for the cable, the **battery socket** for the 2 × AA pack, and the **reset and power button**.

**Edge connector** (the gold strip along the bottom)

9. Five **big pins**, **P0**, **P1**, **P2**, **3V** and **GND**, take crocodile clips. The many **small pins** between them need a breakout board.

## Investigate

1. **Shared pins.** Some small pins also drive the LED grid, two are buttons A and B, and two (P19 and P20) talk to add-on boards. What happens to the screen if a program uses one of the grid's pins for something else?
2. **Power limits.** The micro:bit works at **3 V**, and each pin can only give a **small current**, enough for an LED with its resistor, not a motor. What would happen to a pin if a motor pulled a big current through it? (Read *Board care*, rule 3.)
3. **Radio and Bluetooth.** Two micro:bits can send messages to each other by radio. Think of one robot job where two boards talking would help.

## Modify

An **extension board** (a breakout or motor board) is a bigger board that the micro:bit slides into. Look at the kit's motor board and find:

- **More pins**: all the small edge pins brought out to headers you can plug wires into.
- **More power**: its own battery input, and a **motor driver** that switches battery power to the motor when the micro:bit sends it a small signal. The motor never connects straight to a pin.
- **Easy plugs**: sockets for servos, motors, a buzzer and sensors.

Some pins pass straight through to the headers. Others go over **I2C** (P19 and P20) to a helper chip that runs several motors and servos at once, which is why those pins are shared.

## Make

On the [board map](/electronics/#map-microbit-board), press **Start Find it** and answer the five questions by tapping the right part.


Draw your own **board map**: the front on one side of the page and the back on the other. Number each part and write what it does under the picture. Add a third picture of the motor board and draw an arrow from the motor to the board, not to the micro:bit.

## Teacher notes

- **Timing**: 3 min predict, 10 min run, 7 min investigate, 5 min modify, 5 min make.
- **Where it fits**: after *Board care* and *Microcontroller basics*, before the first coding lesson. The board map (front and back) with its *Find it* challenges is on the Electronics page. Print the [pinout card](/electronics/maps/microbit-board/card/) (A5) for the wall or the kit box.
- **No micro:bits?** Use the on-screen micro:bit in the code editor and the pictures on the *Microcontroller* and *Breakout board* pages.
- **Pico or ESP32 instead?** Use [Meet your board: the Raspberry Pi Pico](/lessons/p2-mcu-03/) or [Meet your board: the ESP32](/lessons/p2-mcu-04/), each with its own board map.
- **micro:bit V1**: older boards have no touch logo, speaker, microphone or microphone light; everything else is the same.
- **Answers**: using a grid pin switches part of the screen off; a motor needs far more current than a pin can give, so it would damage the pin or the board, which is why a motor driver switches the battery's power instead; radio lets one board be a remote control for another, or lets robots in a race report to a timer.
