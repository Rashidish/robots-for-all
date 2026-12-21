---
id: p2-whosent-01
title: 'Who sent this? A team code word'
phase: 2
grades: [5, 6, 7]
mechanism: radio
history: "Roman soldiers changed their watchword every night and passed it on a wooden tablet, so guards could tell friends from strangers."
home_question: "What is a family code word for, and when would you use it?"
cyber: [passwords-and-code-words, account-takeover]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; conditions with text
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain why a name on a message doesn't prove who sent it
  - Send text by radio and check it with a condition
  - Use a shared code word so only the real teammate is trusted
concepts: [impersonation, code word, text, radio, condition]
safety:
  adult_help: false
  notes:
    - Make up a code word just for this lesson. Never use a real password or your family's real code word
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: who-sent-this
hardware: microbit
assessment:
  - I can explain why anyone can pretend to be someone else in a message
  - I can send a text message by radio
  - I can check a message for a code word with an if block
  - I can say when my family would use our code word
prerequisites: [p2-radio-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

When someone takes over a friend's account, they can send messages that look like they come from your friend: "Hi, it's me, my phone broke, send me a code". The name on a message doesn't prove who sent it.

A **code word** that only your team knows does. In the starter program:

- **micro:bit 1 can be the real teammate or a pretender.** Button **A** sends `MANGO GO` (the code word and the message). Button **B** sends just `GO`, like a pretender who doesn't know the word.
- **micro:bit 2 is you.** It checks every message for the code word.

Talk with a partner: what will micro:bit 2 show for each button?

## Run

1. Tap **Run**. Press **A** on micro:bit 1. What does micro:bit 2 show?
2. Press **B** on micro:bit 1. What does micro:bit 2 show now?
3. **Two real micro:bits?** Download each program to its own board, with your class's radio group.

## Investigate

1. Find the `if` block on micro:bit 2. What exactly must the message be?
2. Change the message on button A to `mango go` (small letters). Does micro:bit 2 still trust it? Why?
3. A pretender heard your code word once. What could they do now? What should the team do?
4. In the Python tab, find `receivedString`. Where does it get its text from?

## Modify

Change **one** thing at a time and run after each change:

| Change | Prediction | What happened |
|---|---|---|
| A new code word on both micro:bits | | |
| Button B sends `MANGO STOP` | | |
| A wrong message plays a warning beep | | |
| The code word changes when you press A+B | | |

## Make

Play **Spot the pretender** in groups of three. Two learners share a made-up code word; the third doesn't know it. Each sends messages from micro:bit 1; the receiver trusts only messages with the code word. After three rounds, change the code word without the third learner hearing.

Read the Cyber topic [Passwords and code words](/cyber/passwords-and-code-words/) and plan how your family could choose a code word.

## Try at home

1. Choose a family code word together. Keep it secret: don't write it on a phone or post it.
2. Agree when to use it: if someone says "Mum sent me to fetch you" or a message asks for money or a code.
3. Practise once: a grown-up pretends to send a message; the child asks for the code word.
4. Talk about it: what will we do if someone doesn't know the word?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Made-up code words only** (CY-5): never ask learners to share their family's real code word.
- **Class radio groups only** (CY-3): one group number for the class.
- **Big idea**: checking the sender is a habit. A code word beats a copied name, and later a copied voice (Book 2, chapter 5).
- **Common problems**: micro:bit 2 never trusts the message (capitals and the space must match exactly); nothing arrives (check the radio group).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap with a servo when a pretender's message arrives.
