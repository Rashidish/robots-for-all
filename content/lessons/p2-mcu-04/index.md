---
id: p2-mcu-04
title: 'Meet your board: the ESP32'
phase: 2
grades: [7, 8, 9]
mechanism: microcontroller
history: 'Espressif in Shanghai brought out the ESP32 in 2016, with Wi-Fi and Bluetooth on one cheap chip.'
electronics: [microcontroller, led, button, wires-connectors, voltage-current, regulator, wifi-iot]
controllers: [esp32]
syllabus_links: []
duration_minutes: 30
cost_estimate_zar: 0
parts:
  - { item: ESP32 development board (optional), qty: 1, part: esp-devkit, substitute: the ESP32 board map on the Electronics page }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Find the main parts of an ESP32 board and say what each does
  - Say what the BOOT and EN buttons do
  - Say which pins to leave alone or use with care, and why
concepts: [processor, Wi-Fi, Bluetooth, aerial, USB chip, BOOT, EN, strapping pin, input-only pin]
safety:
  adult_help: false
  notes:
    - Do Board care first. Touch metal before you pick up the board, and hold it by the edges
    - The ESP32's pins work at 3.3 V. Never connect a motor, a mains plug or a coin or button cell to it, and power it only from USB or a battery pack of at most 5 V
hardware: none
assessment:
  - I can point to the ESP32 under its metal lid, the aerial and the USB chip
  - I can say what the BOOT and EN buttons do
  - I can name a pin to use with care and say why
prerequisites: [p2-mcu-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

The **ESP32** is a small board that runs MicroPython, like the micro:bit and the Pico. Its big extra is **Wi-Fi**.

With a partner, guess: what could a robot do with Wi-Fi that it can't do without it? Which part of the board do you think sends and receives the Wi-Fi signal?

## Run

Touch metal first, then hold the board by its edges. Find each part and tick it on paper. No board? Use the [ESP32 board map](/electronics/#map-esp-board): tap a part to read what it does.

1. The **ESP32** under the metal lid: the processor and its memory in one.
2. The **aerial**: the zigzag line drawn on the board at the end of the lid. It sends and receives **Wi-Fi** and **Bluetooth**.
3. The **USB socket** and, next to it, the small **USB chip** that lets a computer talk to the ESP32.
4. Two small buttons: **EN** restarts the board, and **BOOT** is held down while you put MicroPython on.
5. Two lights: a **red power light**, and on most boards a **blue LED** on pin GPIO2 that your program can switch on and off.
6. The **regulator**: it makes 3.3 volts from the USB's 5 volts.
7. The **GPIO pins** along both edges, for wires and parts, with **3V3** and **GND** by the USB socket.

## Investigate

1. **Metal lid.** Why do you think the ESP32 sits under a metal lid, with the aerial poking out past it? (Think about radio signals and metal.)
2. **Pins to use with care.** Open the [ESP32 pinout card](/electronics/boards/esp32/card/). Find a pin marked *strapping*: the board reads it as it starts up. What could go wrong if a part pulls it high or low at that moment?
3. **Input only.** GPIO34 to GPIO39 can only read. Could you light an LED from GPIO35? Why not?

## Modify

Compare the three boards in a table with four columns: *micro:bit*, *Pico*, *ESP32* and *Best for…*. Fill in rows for: wireless, pins you can use, parts already on the board and how you put a program on it.

## Make

On the [ESP32 board map](/electronics/#map-esp-board), press **Start Find it** and answer the questions by tapping the right part.

Plan a robot that needs Wi-Fi: draw it, label the ESP32 and the parts wired to it, and write one sentence about what it sends over Wi-Fi and who receives it.

## Teacher notes

- **Timing**: 3 min predict, 10 min run, 7 min investigate, 5 min modify, 5 min make.
- **Where it fits**: after *Board care* and *Microcontroller basics*, for classes using the ESP32 with MicroPython (Python pathway, enrichment beyond CAPS). Print the [pinout card](/electronics/boards/esp32/card/) (A5) for the wall or the kit box.
- **First time**: the ESP32 needs MicroPython put on it once, from a computer or from a phone; *Send to the ESP32* in the lab shows both ways.
- **Boards differ**: ESP32 boards from different makers put the pins, buttons and lights in slightly different places, and some have no blue LED. Check the markings printed on your board.
- **Wi-Fi and children's data**: projects that send anything over Wi-Fi stay on the school's own network and never send names, photos or locations.
- **Answers**: metal blocks radio signals, so the aerial sits outside the lid; a strapping pin pulled the wrong way can stop the board starting or stop MicroPython going on; GPIO34 to 39 have no output, so they can't light an LED. Wireless is the ESP32's strength; the micro:bit has the most parts built in; the Pico is the cheapest with many pins.
