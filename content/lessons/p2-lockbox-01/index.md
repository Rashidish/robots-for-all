---
id: p2-lockbox-01
title: 'Family lock box: code word, lockout and a servo lock'
phase: 2
grades: [10, 11, 12]
mechanism: servo
history: "Linus Yale Jr. patented his pin tumbler lock in 1861; most front-door keys still work on his idea."
home_question: "What is one account in our family that needs a stronger password or a second step?"
cyber: [passwords-and-code-words, two-step-verification]
electronics: [microcontroller, servo]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Builds on Grades 7-9 - variables, loops, conditions and lists (Book 3 is for Grades 10-12 and adults)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
  - { item: micro servo (optional), qty: 1, part: micro-servo, substitute: the ✔ and ✗ on the micro:bit }
  - { item: small box or a cardboard flap for the lock, qty: 1, substitute: a cereal box }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: the USB cable }
outcomes:
  - Explain why lockouts and a second step make guessing a password much harder
  - Build a code word from button presses with a number that grows digit by digit
  - Lock out for a minute after 3 wrong tries and turn a servo to open
concepts: [password, code word, lockout, two-step verification, servo]
safety:
  adult_help: false
  notes:
    - Make up a code just for this lesson. Never use a real password or PIN
    - Power the micro:bit and servo only from the USB cable or a 2 × AA battery pack. Never use coin or button cells
    - Keep fingers away from the servo arm while it moves
starter_program: family-lock-box
hardware: microbit
assessment:
  - I can explain why 3 wrong tries should lock a box or an account for a while
  - I can build a number from button presses with multiply and add
  - I can turn a servo to open a lock when the code is right
  - I can name one account at home that needs a second step
prerequisites: [p2-cheap-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A lock box keeps a spare key or a note of the family code word. Its code is three button presses: **A A B**. Each press adds a digit (A is 1, B is 2), so the code is the number **112**. Three wrong codes in a row lock the box for a minute (it sleeps).

- Right code: ✔, and the servo on pin 0 turns to 90° to open the flap.
- Wrong code: ✗, the servo stays shut.

Predict: how many different 3-press codes are there? How long would it take to try them all with a one-minute lockout after every three wrong tries?

## Run

1. Tap **Run**. Press **A**, **A**, **B**. What do you see?
2. Try three wrong codes. What happens? Can you open it while it sleeps?
3. **A real micro:bit and servo?** Plug the servo into pin 0, 3V and GND (brown to GND), tape a cardboard flap to the arm and try it.

## Investigate

1. Trace `entry` for **A A B**: 0, then 1, then 11, then 112. Which block does it?
2. Where is `wrong` counted, and where is it set back to 0?
3. Why does a lockout help so much more than a longer code alone, when someone is guessing?
4. What would be a **second step** for this box (something you have, not just something you know)?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A 4-press code | | |
| The lockout doubles each time: 1 minute, then 2, then 4 | | |
| A second micro:bit must send an "approve" by radio before it opens (two-step) | | |
| The servo closes again by itself after 10 seconds | | |

## Make

Build the box: a small box or cardboard flap, the servo as the latch, the micro:bit on the front. Then write your **Family Lookout Plan** card: our code word for calls and voice notes, which accounts have two-step verification, who we call if something goes wrong, and where the bank's number is (on the card or in the app).

Read the Cyber topics [Passwords and code words](/cyber/passwords-and-code-words/) and [Two-step verification](/cyber/two-step-verification/).

## Try at home

1. Pick one important account (email, banking or WhatsApp) and switch on two-step verification together.
2. Agree a family code word for calls and voice notes asking for money or codes.
3. Write the Family Lookout Plan and keep it somewhere private.
4. Talk about it: which of our passwords would be easy for someone else to guess?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min build and plan.
- **Made-up codes only** (CY-5): never ask for a real password, PIN or the family's real code word.
- **Big idea**: guessing is slow when wrong tries are limited, and a second step stops a stolen password on its own. This is the Book 3, chapter 7 rule (CY-0: final book text later).
- **Servo wiring**: signal to pin 0, power to 3V, ground to GND; a micro servo draws little current, but use fresh AA batteries.
- **Common problems**: nothing opens (the presses before a lockout were counted; wait for the box to wake, then enter the code again).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) servo arm can be the lock's latch.
