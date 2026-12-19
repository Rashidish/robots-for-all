---
id: p2-beacon-01
title: 'Hot and cold: who can find your phone?'
phase: 2
grades: [5, 6, 7]
mechanism: radio
history: "The first GPS satellite was launched in 1978. Phones began finding their place with GPS in the 2000s."
home_question: "Which apps on our phones can see where we are, and do they need to?"
cyber: [location-sharing]
electronics: [microcontroller, radio-bluetooth]
interests: [games]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; events and timers
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain how a phone that shares its location lets others find it
  - Send a message every second with an "every" loop, and stop it with a variable
  - Use a timer to notice when messages stop arriving
concepts: [location sharing, beacon, privacy, radio, timer, variable]
safety:
  adult_help: false
  notes:
    - Play only on the school grounds or in the classroom, with your teacher's boundaries. Never share a real location to test this
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: hot-and-cold
hardware: microbit
assessment:
  - I can explain what location sharing is and who might see it
  - I can make my micro:bit send a message every second
  - I can switch the messages off with a Private button
  - I can name one place I should never share in a public post
prerequisites: [p2-radio-01]
next: p2-challenge-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Many phones and apps share where you are: a map pin, a photo's hidden place, a "live location" in a chat. Sharing with your family can help. Sharing with everyone lets strangers find you.

In the starter program:

- **micro:bit 1 is a phone with location sharing on.** Every second it sends its place (the number 7) by radio. Button **B** turns **Private** on (it stops sending); **A** turns sharing back on.
- **micro:bit 2 is a finder.** Each message it hears shows a **target**. If nothing arrives for 3 seconds it shows a **confused face**: it has lost you.

Predict: what will micro:bit 2 show a few seconds after you press **B** on micro:bit 1?

## Run

1. Tap **Run**. Watch micro:bit 2 show the target.
2. Press **B** on micro:bit 1 (Private). Count to 3. What does micro:bit 2 show?
3. Press **A** to share again.
4. **Two real micro:bits?** Download each program to its own board on your class's radio group. One learner hides the "phone" somewhere in the classroom; the finder walks around. Where do the messages stop arriving (walls, distance)? Then press Private: can the finder still find it?

## Investigate

1. Find the **every 1000 ms** block. What does it do each second?
2. Which variable decides whether the phone sends? What are its two values?
3. On micro:bit 2, find the block that remembers *when* the last message arrived. Why does it use `running time`?
4. Change 3000 to 10000. How long does the finder take to notice now?
5. Real phones send more than "7": what could a location message really tell someone?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| The phone sends every 5 seconds | | |
| Private shows a padlock-like square instead of a sleeping face | | |
| The finder counts how many messages it heard | | |
| The phone shares only while you hold button A | | |

## Make

Design a **share only with family** rule: the phone sends its place only after the finder sends a family code number first (hint: use the radio number the finder sends). Test it: can a finder who doesn't know the number find the phone?

Read the Cyber topic [Location sharing](/cyber/location-sharing/) and list two places you should never share in a public post.

## Try at home

1. Together, open the settings on a family phone and find where location sharing is (don't change anything you're unsure about).
2. Make a list: which apps can see where we are? Does each one need to?
3. Agree a family rule: who can see our live location, and when do we turn it off?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Class radio groups only** (CY-3): give the class one group number and keep it for the lesson.
- **Boundaries**: set clear play areas for the hide-and-find game; nobody leaves the school grounds.
- **Big idea**: a beacon is only findable while it broadcasts. Private stops the broadcast. The on-screen micro:bits are always in range; real ones lose messages through walls and distance.
- **Signal strength**: real micro:bits can measure how strong a message is; our blocks don't show it yet, so the real-board game uses "messages arrive or stop" for hot and cold.
- **Common problems**: the finder always shows the confused face (different radio groups, or the phone is on Private).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap when the finder hears the phone.
