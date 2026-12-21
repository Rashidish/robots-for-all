---
id: p2-mcu-03
title: 'Meet your board: the Raspberry Pi Pico'
phase: 2
grades: [7, 8, 9]
mechanism: microcontroller
history: 'The Raspberry Pi Pico came out in January 2021 with Raspberry Pi''s own chip, the RP2040, for 4 US dollars.'
electronics: [microcontroller, led, button, wires-connectors, voltage-current, battery-pack, regulator]
controllers: [pico]
syllabus_links: []
duration_minutes: 30
cost_estimate_zar: 0
parts:
  - { item: Raspberry Pi Pico (optional), qty: 1, part: raspberry-pi-pico, substitute: the Pico board map on the Electronics page }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Find the main parts of the Pico and say what each does
  - Say how the Pico is different from the micro:bit
  - Say which pins give power and which pins to leave alone
concepts: [processor, memory chip, BOOTSEL, GP pin, 3V3, VSYS, regulator]
safety:
  adult_help: false
  notes:
    - Do Board care first. Touch metal before you pick up the board, and hold it by the edges
    - The Pico's pins work at 3.3 V. Never connect a motor, a mains plug or a coin or button cell to it, and never put more than 5.5 V into VSYS
hardware: none
assessment:
  - I can point to the processor, the memory chip, the BOOTSEL button and the LED
  - I can find the 3V3, GND and VSYS pins
  - I can say two ways the Pico is different from the micro:bit
prerequisites: [p2-mcu-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

You have met the micro:bit. The **Raspberry Pi Pico** is another small board that runs MicroPython. It is long and thin, with a row of pins down each side.

With a partner, guess: the micro:bit has buttons, a screen of lights, a speaker and sensors on the board. Which of those do you think the Pico has? What might it have instead?

## Run

Touch metal first, then hold the board by its edges. Find each part and tick it on paper. No board? Use the [Pico board map](/electronics/#map-pico-board): tap a part to read what it does.

1. The **processor** in the middle: the square chip that runs your program. A **temperature sensor** is inside it.
2. The **memory chip** beside it: it keeps your program when the power is off.
3. The **micro USB socket** at one end, for the cable to a computer.
4. The **BOOTSEL button**: hold it down while you plug the cable in, and the Pico shows up like a USB stick so you can put MicroPython on it.
5. A small **LED** on the board, for your program to switch on and off.
6. The **regulator**: it makes 3.3 volts from the USB or a battery.
7. The **GP pins** along both edges, for wires and parts. Count them: the Pico has 26 you can use.
8. Three **debug pins** at the far end, for grown-ups testing the board.

## Investigate

1. **What is missing?** The Pico has no screen of lights, no buttons A and B, no speaker and no motion sensor. Where would you get them from? (Hint: parts you wire to the pins.)
2. **Power pins.** At the USB end, find **VSYS** (a battery pack goes in here, up to 5.5 V), **GND** (the way back) and **3V3** (3.3 V out, a small current). Why must a motor never be wired straight to a GP pin?
3. **Pins to leave alone.** Open the [Pico pinout card](/electronics/boards/pico/card/). Which pins does it say to leave alone, and why?

## Modify

Compare the two boards in a table with three columns: *micro:bit*, *Pico* and *Which is better for…?* Fill in rows for: pins you can use, parts already on the board, how you put a program on it, and price.

## Make

On the [Pico board map](/electronics/#map-pico-board), press **Start Find it** and answer the questions by tapping the right part.

Draw your own Pico map from the top. Number each part and write what it does under the picture. Circle the three power pins in a different colour.

## Teacher notes

- **Timing**: 3 min predict, 10 min run, 7 min investigate, 5 min modify, 5 min make.
- **Where it fits**: after *Board care* and *Microcontroller basics*, for classes using the Pico with MicroPython (Python pathway, enrichment beyond CAPS). Print the [pinout card](/electronics/boards/pico/card/) (A5) for the wall or the kit box.
- **First time**: the Pico needs MicroPython put on it once. In the lab, *Send to the Pico* shows the steps (hold BOOTSEL, plug in, copy the file).
- **Pico W**: the Pico W looks the same with a metal lid at one end for Wi-Fi and Bluetooth; its LED is switched on through the Wi-Fi chip.
- **Answers**: parts like LEDs, buttons, a buzzer and sensors are wired to the GP pins; a motor pulls far more current than a pin can give, so a motor driver switches battery power instead; the pins to leave alone are used inside the board (for the regulator, the LED and measuring the battery). The Pico has more pins and costs less; the micro:bit has more parts built in and is easier to start with.
