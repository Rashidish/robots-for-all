---
id: p3-python-02
title: A radio messenger in Python
phase: 3
grades: [7, 8, 9]
mechanism: radio
history: "In 1901 Guglielmo Marconi's team sent the first radio signal across the Atlantic Ocean, the letter S in Morse code."
home_question: "How did your two micro:bits know which messages were for them?"
electronics: [microcontroller, radio-bluetooth, button]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 4 Build - a whole project in Python from a plan (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - plan, write, test and improve a program for a real problem (to confirm)
duration_minutes: 90
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Plan and write two programs that talk to each other by radio
  - Send and receive text with `radio.send` and `radio.receive`
  - Use a radio group so only your micro:bits hear each other
concepts: [radio, group, send, receive, message, None]
safety:
  adult_help: false
  notes:
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can make two micro:bits send messages to each other
  - I can explain why both need the same radio group
  - I can explain why radio.receive() can give back None
  - I can test both programs and fix a mistake in either
prerequisites: [p3-python-01, p2-radio-01]
next: p3-python-03
templates: []
starter_program: radio-messenger
program_checks: [{ check: runs }]
hardware: microbit
track: python
stage: 4
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

**The problem**: two people in a group need to send short messages without talking: "yes", "no" and "help". Each has a micro:bit.

The editor opens with **two micro:bits**, each with an empty file. Plan on paper first:

- Which button sends which message? What does the other micro:bit show for each?
- `radio.receive()` gives back the message, or `None` when nothing has arrived. What should your program do with `None`?
- Why must both micro:bits use the same `radio.config(group=...)`?

## Run

Write both programs from your plan:

1. In both: `radio.on()` and `radio.config(group=...)` with your group number (0 to 255).
2. In both, inside a `while True:` loop: send a message when a button is pressed, for example `radio.send("yes")`.
3. In both, in the same loop: `message = radio.receive()`, and `if message == "yes":` show a picture.

Tap **Run**, press a button on one micro:bit and watch the other. Look at the **Checks**.

## Investigate

1. Change the group on one micro:bit only. What happens? Why?
2. Show the message with `display.scroll(message)` without checking for `None` first. What does the message under the code say?
3. Send a message 20 times quickly. Are any lost?

## Modify

1. Add a "help" message for pressing A and B together, with a sound on the other micro:bit.
2. Make each micro:bit show a tick when its message arrived: the other one sends back "ok".

## Make

Make a **classroom quiz buzzer**: the teacher's micro:bit sends "go", and the first player to press A after "go" sends their number. The teacher's micro:bit shows who was first. Test it with three micro:bits if you have them.

## Try at home

1. Agree on three hand signals with your family: yes, no and help.
2. Stand on opposite sides of a room and send each other questions with the signals only.
3. What went wrong? Did anyone miss a signal?
4. Talk about it: radios need an agreed "language" too, like the group number and the messages.

## Teacher notes

- **Timing**: 20 min plan, 40 min write and test both programs, 30 min modify and make.
- **Stage 4 (Build)**: two empty files. Pairs work well: one person writes each micro:bit, and they agree the messages first.
- **On screen**: the two on-screen micro:bits share one radio, like two real ones in the same room.
- **One possible answer** (the same on both, with a different picture for each message):

  ```python
  radio.on()
  radio.config(group=12)
  while True:
      if button_a.was_pressed():
          radio.send("yes")
      if button_b.was_pressed():
          radio.send("no")
      message = radio.receive()
      if message == "yes":
          display.show(Image.YES)
      elif message == "no":
          display.show(Image.NO)
      sleep(20)
  ```

- **Radio**: the micro:bit radio is low power and short range (about 10 to 20 metres), so it is safe and legal to use in class.
