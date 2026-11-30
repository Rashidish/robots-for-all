---
id: wifi-iot
title: Wi-Fi and the Internet of Things
family: nerves
grades: [7, 8, 9]
card: "Wi-Fi joins a device to the internet, so readings can reach a phone anywhere. Devices that sense and share this way are called the Internet of Things."
history: "In 1982 a drinks machine at Carnegie Mellon University was put on the network to report if drinks were cold: an early IoT device."
picture_alt: "A small board with Wi-Fi (1) sending a reading to a router (2), which passes it over the internet to a phone (3)."
stand_ins:
  - { item: "a phone sending a message over Wi-Fi" }
real_part: "an ESP32 board or a Raspberry Pi Pico W"
lessons: []
learn_first: [radio-bluetooth]
related: [radio-bluetooth, single-board-computer]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate and Senior Phase)
    topic: "Robotic skills: input, process and output devices (2021 draft, to confirm)"
safety:
  adult_help: true
  notes:
    - "An adult plugs in the Wi-Fi router"
    - "Never put passwords or personal information in a program you share"
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. A board with Wi-Fi (1) connects to a router (2), like a phone does.
2. It sends readings, such as the temperature, over the internet.
3. An app on a phone (3) shows the readings from anywhere. Many sensors sharing like this make the Internet of Things.

## Try it

1. List three things at home or school that could send a reading to a phone. What would each measure?
2. What could go wrong if anyone could read your sensor's data?
