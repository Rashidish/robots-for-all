---
id: button
title: Button
family: senses
grades: [4, 5, 6, 7, 8, 9]
card: A button is the simplest sense. Pressing it joins two metal parts inside, so a tiny current flows and the microcontroller knows it was pressed.
history: "Push-button electric doorbells spread in the 1880s. The same simple switch now lets us give a computer an input."
picture_alt: "A small push button: a red cap on top (1), a black body with a spring inside (2) and two metal legs underneath (3). An arrow shows a finger pressing down."
stand_ins:
  - { item: buttons A and B on the micro:bit, note: already on the board }
  - { item: two strips of kitchen foil on card that touch when you press them }
real_part: a tactile push button (switch)
lessons: [p2-button-01, p2-lab-02, p2-lab-08]
learn_first: [microcontroller]
related: [led]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: RS.4.1 Input devices (2021 draft, to confirm)
caps: [RS.4.1]
safety:
  adult_help: false
  notes:
    - Only connect a button to a micro:bit or a battery pack of 2 to 4 AA batteries. Never to mains
status: in_review
ai_generated: true
reviewed_by: null
---

## How it works

1. You press the **cap** (1).
2. Inside the **body** (2), a springy metal piece touches another one, so the two **legs** (3) are joined.
3. A tiny current can now flow. The microcontroller sees it and knows: "pressed". When you let go, the spring pushes the cap back up.

## Try it

1. In the code editor, make button A show a happy face and button B a sad face.
2. Press both buttons at once. What does the micro:bit do? Why?
