---
id: p2-readend-01
title: 'Read it to the end: what am I approving?'
phase: 2
grades: [10, 11, 12]
mechanism: radio
history: "Before computers, banks sent money by telegraph with a secret test key worked out from the message, to prove it was real."
home_question: "Before you approve anything in a banking app, what do you read first?"
cyber: [one-time-codes, two-step-verification, account-takeover]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Builds on Grades 7-9 - variables, conditions and radio between micro:bits (Book 3 is for Grades 10-12 and adults)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain why an approval or a one-time code says what it approves, and why to read it to the end
  - Send a request by radio and reply APPROVE or CANCEL with a number
  - Say what to do when a caller asks you to approve something
concepts: [one-time code, approval, request, radio, condition]
safety:
  adult_help: false
  notes:
    - Use made-up amounts and messages only. Never practise on a real banking app or a real phone number
    - A real bank never asks you to read out a code or approve something on a call. Hang up and phone the number on your card or in your app
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: read-it-to-the-end
hardware: microbit
assessment:
  - I can explain why I read a request to the end before I approve it
  - I can send a request and an answer between two micro:bits
  - I can use an if block to act on APPROVE or CANCEL
  - I can say what I do when a caller asks me to approve something
prerequisites: [p2-radio-01]
next: p2-heartbeat-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A caller says they are from your bank: "We're stopping a fraud. You'll get a message; just approve it so we can log you in." The message on your phone says something else. The words on the screen are the truth; the voice on the phone is not.

In the starter program:

- **micro:bit 2 is the bank's system.** Button **A** sends `LOG IN`. Button **B** sends `PAY R900`.
- **micro:bit 1 is your banking app.** It scrolls the request in full, then shows **?**. **A** approves (sends 1); **B** cancels (sends 0).

Predict: the caller says "it's a log-in". You press **B** on micro:bit 2. What do you see on micro:bit 1, and what should you press?

## Run

1. Tap **Run**. Press **A** on micro:bit 2. Read the whole message on micro:bit 1, then approve with **A**. What does micro:bit 2 show?
2. Press **B** on micro:bit 2. Read it to the end. Cancel with **B**.
3. Try pressing **A** on micro:bit 1 *before* the message has finished scrolling. Why is that the mistake scammers hope for?
4. **Two real micro:bits?** Download each program to its own board on your class's radio group.

## Investigate

1. Which block on micro:bit 1 shows the request? Why does it show the *whole* request before the **?**
2. What number does each button send, and how does micro:bit 2 decide between ✔ and ✗?
3. A real approval often comes with a one-time code. Why does a code only help if you never give it to anyone, not even "the bank"?
4. What could micro:bit 2 add to the message so you know *which* payment you're approving?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| micro:bit 2 adds the receiver's name to `PAY R900` | | |
| micro:bit 1 sends a fresh random code with its answer, and micro:bit 2 shows it | | |
| micro:bit 1 cancels by itself if nobody answers in 30 seconds | | |
| Both micro:bits work out a code from the same secret number and the request (a "test key") | | |

## Make

In pairs, write three phone scripts a scammer might use ("we're reversing a payment", "your account is locked", "confirm your new card"). Your partner reads each one while you run the program and must decide from the screen alone. Then write your rule: *"I approve only what I started, and only after reading it to the end."*

Read the Cyber topics [One-time codes](/cyber/one-time-codes/) and [Two-step verification](/cyber/two-step-verification/).

## Try at home

1. Open your own banking or phone app together (no codes, no passwords on show) and find where approvals appear.
2. Agree a family rule: nobody approves or reads out a code because of a call, SMS or message.
3. Write the bank's number from the back of your card where the family can find it.
4. Talk about it: what would you say to a caller who asks you to "just approve it"?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Class radio groups only** (CY-3): give the class one group number and keep it for the lesson.
- **No real numbers or apps** (CY-5): say "the number on your card or in your app"; never put real bank numbers on the board.
- **Big idea**: an approval or code is a signature. The screen says what you sign; read it to the end. This is the Book 3, chapter 1 rule (CY-0: final book text later).
- **For adults**: this lesson also works as a staff or parent session with the talk at the end of Make.
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap when micro:bit 2 shows ✗.
