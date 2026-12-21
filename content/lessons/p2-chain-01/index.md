---
id: p2-chain-01
title: 'Chain message: one tap stops a scam'
phase: 2
grades: [5, 6, 7]
mechanism: radio
history: "In 1935 the Send-a-Dime chain letter swamped the post office in Denver, USA, with copies sent on by readers."
home_question: "What would you do if a message said 'Send this to 10 friends for free data'?"
cyber: [fake-giveaways, digital-footprint]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; events and variables
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive numbers)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain how a chain message spreads from one person to the next, and how fast it grows
  - Send a number by radio and pass it on with one added
  - Use a variable as a switch, so one button press stops the chain
concepts: [chain message, scam, radio, group, variable, event]
safety:
  adult_help: false
  notes:
    - Use only made-up messages. Never forward a real chain message, link or code to test this
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: chain-message
hardware: microbit
assessment:
  - I can explain why a chain message reaches so many people so fast
  - I can follow how the number grows each time the message is passed on
  - I can use a variable to stop my micro:bit passing the message on
  - I can say what to do when a "free data" message arrives
prerequisites: [p2-radio-01]
next: p2-codekeeper-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A message arrives: **"Free data for everyone! Send this to 10 friends to claim it."** It isn't true. Scammers use messages like this to spread fast, collect phone numbers or send people to a fake page. Each person who forwards it helps the scam.

In this lesson two micro:bits pass a pretend chain message by radio. The message is a **number**: how many times it has been passed on.

Tap **Open the starter program in the code editor** (near the end of this page). Look at both programs. Don't run them yet.

Talk with a partner:

- What happens on micro:bit 2 when a number arrives?
- Why does it send back the number **plus 1**?
- What does button **B** do? What is the variable `stopped` for?

## Run

1. Tap **Run**. Both micro:bits show a happy face.
2. Press **A** on micro:bit 1. It sends **1**. Watch the number grow as the two micro:bits pass it back and forth.
3. Press **B** on either micro:bit. What happens to the chain?
4. **Two real micro:bits?** Download each program to its own board (choose **micro:bit 1** or **micro:bit 2** under *Which micro:bit's program?*). Use the radio group your teacher gives the class.

## Investigate

1. Each pass adds 1. In a real chain each person sends to **10** friends. After 3 rounds, how many people have it? (10, then 100, then 1 000.)
2. Find the `if` block. What does micro:bit 2 do when `stopped` is 1?
3. Press **B** on micro:bit 2 only. Does the chain still stop? Why?
4. In the Python tab, find `stopped = 1`. Which line checks it?
5. Change the pause from **1000** to **200**. What changes? Which is more like a real message on a phone?

## Modify

Change **one** thing at a time and run after each change:

| Change | Prediction | What happened |
|---|---|---|
| Add 10 instead of 1 each time | | |
| Show a sad face when the chain is stopped | | |
| Press A again after stopping: does it start? | | |
| Button A on micro:bit 2 sets `stopped` back to 0 | | |

## Make

Make a **class chain**. Everyone downloads the same program to a real micro:bit (or uses one on-screen pair per group). One learner starts the chain. Count how many boards it reaches in 10 seconds. Then try again: this time one learner presses **B** straight away. How far does it get?

Write one sentence for a poster: **"When a free data message arrives, I …"**. Use the Cyber topic [Fake giveaways](/cyber/fake-giveaways/) for help.

## Try at home

1. Play Pass it on: one person whispers "Free data!" to the next, who whispers it to two people, and so on.
2. Count how many people know after three rounds.
3. Now play again. This time the second person says "Stop, that's a scam!" and doesn't pass it on.
4. Talk about it: what is one real message you should never forward?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Class radio groups only** (CY-3): give the class one group number and keep it for the lesson. Never use radio to message people outside the class.
- **Big idea**: one person stopping the message breaks the chain for everyone after them. This is the Book 2 rule for chapter 1 (CY-0: the final book text comes later).
- **Common problems**: nothing happens (both boards need the same group, and micro:bit 2 must be running); the chain never stops on real boards (every board needs its own B press, or set them all to `stopped`).
- **Lookout rhino**: classes that built the [Lookout rhino](/lessons/p1-lookout-01/) can add a servo so the bird flaps when the chain is stopped.
