---
id: p2-codekeeper-01
title: 'Code keeper: a code that works once'
phase: 2
grades: [5, 6, 7]
mechanism: radio
history: "Banks began sending one-time codes by text message in the 2000s, so a stolen password alone could no longer empty an account."
home_question: "Who should you ever tell a one-time code to?"
cyber: [one-time-codes, two-step-verification]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; variables and conditions
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive numbers)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain what a one-time code is and why it works only once and only for a short time
  - Make a random 6-digit code and send it by radio
  - Check a code with a condition that uses AND (right code, not used, not too old)
concepts: [one-time code, random, variable, condition, AND, timer]
safety:
  adult_help: false
  notes:
    - Use only the made-up codes the micro:bit makes. Never type or say a real code from a phone or bank
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: code-keeper
hardware: microbit
assessment:
  - I can explain why a one-time code stops working after it is used
  - I can make a random 6-digit number and send it by radio
  - I can read a condition with AND and say when it is true
  - I can say who I should never give a one-time code to
prerequisites: [p2-radio-01]
next: p2-whosent-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

When you sign in to some apps, the app sends a **one-time code** to your phone. Typing it in proves that the person signing in has your phone. The code works **once**, and only for a short time.

A scammer who knows a password still needs that code, so they try to trick people into reading it out. **Nobody real ever needs you to tell them your code**, not even someone who says they're from the bank.

In the starter program:

- **micro:bit 1 is the app.** Press **A** and it makes a random 6-digit code and sends it to the phone.
- **micro:bit 2 is the phone.** It shows the code. Press **A** on it to "type the code in" (send it back).

Talk with a partner: what will micro:bit 1 show if the code is right? What if you send it twice? What if you wait a minute?

## Run

1. Tap **Run**. Press **A** on micro:bit 1. Watch the code scroll on micro:bit 2.
2. Press **A** on micro:bit 2. Does micro:bit 1 show ✔ (YES)?
3. Press **A** on micro:bit 2 again. What does micro:bit 1 show now? Why?
4. Make a new code, wait more than 30 seconds, then send it. What happens?
5. **Two real micro:bits?** Download each program to its own board, with your class's radio group.

## Investigate

1. Find the `if` block on micro:bit 1. It has **three** checks joined with **and**. Name each check.
2. Which block makes the code stop working after one use?
3. Which block makes it stop after 30 seconds? What does `running time` measure?
4. Why is the code **random**? What if it were always 123456?
5. In the Python tab, find `random.randint`. What are the smallest and largest codes it can make?

## Modify

Change **one** thing at a time and run after each change:

| Change | Prediction | What happened |
|---|---|---|
| Codes last 10 seconds instead of 30 | | |
| A wrong code plays a low beep | | |
| Codes have 4 digits (1000 to 9999) | | |
| Count wrong codes; after 3, show a skull | | |

Which change makes it harder for a scammer who guesses codes?

## Make

Play **Don't tell the code**. One learner holds the "phone" micro:bit and one plays a caller who says they're from the bank. The caller asks for the code; the phone holder refuses and says what to do instead: hang up and phone the number on the card or in the app. Then swap.

Read the Cyber topic [One-time codes](/cyber/one-time-codes/) and add one red flag to your class poster.

## Try at home

1. Agree with your family: **we never read out a one-time code to anyone**.
2. Ask a grown-up to show you (without opening it) where codes arrive on their phone.
3. Play the caller game from the lesson: one person asks for "the code", the other says no and hangs up.
4. Talk about it: who could you ask if a caller says you must give the code?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Made-up codes only** (CY-5): the micro:bit makes the codes; never use a real phone or account in class.
- **Class radio groups only** (CY-3): one group number for the class.
- **Big idea**: a one-time code is a second key that changes every time. The AND condition (right code, not used, not too old) is exactly why it is hard to steal.
- **Common problems**: micro:bit 1 shows ✗ straight away (it got an old code: press A on micro:bit 1 first); the code scrolls slowly (6 digits take a while; wait for it to finish).
- **Lookout rhino**: add a servo to the [Lookout rhino](/lessons/p1-lookout-01/) so the bird flaps on a wrong code.
