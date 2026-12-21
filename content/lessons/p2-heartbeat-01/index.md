---
id: p2-heartbeat-01
title: 'Heartbeat: when a phone goes quiet'
phase: 2
grades: [10, 11, 12]
mechanism: radio
history: "For over 100 years trains have used a dead man's switch: if the driver stops pressing, the train brakes."
home_question: "If your phone suddenly has no signal for no reason, who do you call and how?"
cyber: [sim-swap, account-takeover]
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
  - Explain how a SIM swap moves your number to a scammer's SIM and why sudden no signal is a warning
  - Send a heartbeat by radio every second and raise an alarm when it stops
  - Use the running time to measure how long since the last message
concepts: [SIM swap, heartbeat, timeout, running time, radio]
safety:
  adult_help: false
  notes:
    - Use made-up messages only. Never take out a SIM card or change real phone settings in class
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: heartbeat
hardware: microbit
assessment:
  - I can explain why a phone that suddenly has no signal can be a warning
  - I can send a message every second with an every block
  - I can raise an alarm when no message has arrived for 5 seconds
  - I can say what I would do first if my phone lost signal for no reason
prerequisites: [p2-readend-01]
next: p2-callback-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

In a **SIM swap**, a scammer convinces a phone shop or call centre to move your number to their SIM card. Your phone suddenly shows *no signal* or *SOS only*, and their phone now gets your SMS codes. The warning is the silence.

In the starter program:

- **micro:bit 1 is your phone.** Every second it sends a "heartbeat" by radio. Button **A** switches its signal off and on (the swap).
- **micro:bit 2 is the bank watching.** Each heartbeat shows a heart. If no heartbeat arrives for 5 seconds, it shows ✗ and beeps.

Predict: how long after you press **A** on micro:bit 1 will micro:bit 2 raise the alarm?

## Run

1. Tap **Run**. Watch the heart on micro:bit 2.
2. Press **A** on micro:bit 1. Count the seconds until micro:bit 2 shows ✗.
3. Press **A** again. What happens on micro:bit 2?
4. **Two real micro:bits?** Download each program to its own board on your class's radio group. Walk one away until the alarm sounds.

## Investigate

1. Find `last` on micro:bit 2. When is it set? What does `running time - last` measure?
2. Why does micro:bit 2 check in a **forever** loop rather than when a message arrives?
3. What would happen with a 1-second limit instead of 5? Why do real systems wait a little before raising an alarm?
4. Your phone can't send its own alarm once its number is gone. Who else could notice?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Alarm after 10 seconds instead of 5 | | |
| micro:bit 2 counts how many alarms there were | | |
| The heartbeat sends a number that goes up by 1 each time, and micro:bit 2 checks none are missing | | |
| micro:bit 2 shows the heart again only after 3 heartbeats in a row | | |

## Make

Make a **No signal plan** card: the three things you do if your phone loses signal for no reason (use another phone or Wi-Fi to call your network and your bank on the numbers on your card or in your app; check your bank app for new devices; tell a family member). Compare cards and agree on one class version.

Read the Cyber topic [SIM swap](/cyber/sim-swap/).

## Try at home

1. Find your network's help number and your bank's number (on the card or in the app), and save them somewhere another family member can reach.
2. Ask your network whether it offers a SIM-swap lock or extra checks.
3. Agree who in the family you call from another phone if yours goes quiet.
4. Talk about it: why is "no signal" sometimes more than bad reception?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Class radio groups only** (CY-3); boards on other groups never interfere.
- **No real numbers** (CY-5): learners write "the number on your card or in your app", not real numbers.
- **Big idea**: when something that should keep talking goes quiet, that silence is a signal. This is the Book 3, chapter 2 rule (CY-0: final book text later).
- **Common problems**: micro:bit 2 alarms at once (micro:bit 1 isn't running yet or is on another group).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap on the alarm.
