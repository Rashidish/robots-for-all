---
id: p2-radio-01
title: 'Rhino collar: send a reading by radio'
phase: 2
grades: [7, 8, 9]
mechanism: radio
art: mpho
history: "Scientists began tracking wild animals with radio collars in the 1960s, starting with grizzly bears in the USA."
home_question: "How can a collar send a reading without wires?"
electronics: [microcontroller, temperature-sensor, buzzer-speaker, radio-bluetooth, battery-pack]
interests: [animals, nature]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive numbers)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; R.6 mimic a robot in a simulated block environment; R.7 create, test and run robot instructions; D.4 uses of ICT; D.7 input, processing and output
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain how two micro:bits send numbers to each other by radio, and why they need the same group
  - Send a reading (the temperature) from one micro:bit and show it on another
  - Find and fix a radio bug where the groups don't match
  - Use a condition to warn the ranger when a reading is too high
concepts: [radio, group, send, receive, sensor, condition, Internet of Things]
safety:
  adult_help: false
  notes:
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
    - Don't heat a micro:bit to test the temperature. Hold it in your hand or leave it in the sun for a minute, never near a flame, stove or heater
starter_program: rhino-collar
hardware: microbit
assessment:
  - I can explain why both micro:bits need the same radio group
  - I can send the temperature from one micro:bit and show it on the other
  - I can find and fix a bug where the message doesn't arrive
  - I can change the program so the ranger hears a beep only when it's too hot
prerequisites: [p2-display-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Rangers put **tracking collars** on rhinos. A small computer in the collar measures things (where the rhino is, how warm it is) and sends the readings **by radio** to the rangers, so they don't have to get close to the animal.

In this lesson you build a pretend collar and ranger station with **two micro:bits**:

1. **micro:bit 1 is the collar.** Every 2 seconds it measures the **temperature** and sends the number by radio.
2. **micro:bit 2 is the ranger's receiver.** When a number arrives it shows it, and it beeps if the number is more than 30.

Tap **Open the starter program in the code editor** (near the end of this page). You'll see two buttons above the micro:bits: **micro:bit 1** and **micro:bit 2**. Each has its own program. Look at both, but don't run them yet.

Talk with a partner:

- Both programs start with **radio set group 7**. What do you think the group is for?
- What will micro:bit 2 show, and how often?
- When will micro:bit 2 beep?

## Run

1. Tap **Run** under micro:bit 1. Both micro:bits start.
2. Watch micro:bit 2. Each time a number arrives you see **📶** under it. Was your prediction right?
3. Open **Sensors** under micro:bit 1 and move the **temperature** slider above 30. What happens on micro:bit 2?
4. **Two real micro:bits?** Choose **micro:bit 1** under *Which micro:bit's program?*, then **Download .hex** (or **Send to micro:bit**) for the first board. Choose **micro:bit 2** for the second board. Power both. Does it work the same?

## Investigate

1. On micro:bit 2, change the group to **8**. Run again. What happens? Why?
2. Change it back to 7. Now change the collar's pause to **500**. What changes on micro:bit 2?
3. Find the block on micro:bit 2 that decides when to beep. What would happen if you changed **>** to **<**?
4. In the Python tab, find `radio.config(group=7)` and `radio.send(...)`. Which line in micro:bit 2's Python receives the number?
5. **Signal strength:** real radios get weaker with distance and walls. The on-screen micro:bits are always "close". Where on a game reserve would a collar's message not reach the rangers?

## Modify

Change **one** thing at a time and run after each change:

| Change | Prediction | What happened |
|---|---|---|
| Collar sends every 5 seconds | | |
| Ranger beeps above 25 instead of 30 | | |
| Collar sends the light level instead of the temperature | | |
| Ranger shows a warning icon instead of beeping | | |

Which change would save the collar's battery? Why does that matter on a real rhino?

## Make

Design your own **two-micro:bit tracker** for an animal or a place you care about: a dog, a vegetable garden, a classroom, a water tank. Decide:

- what micro:bit 1 measures (temperature, light, movement with the accelerometer, or button presses);
- what micro:bit 2 does when a message arrives;
- one **condition** that warns a person.

Use your own radio group number, so your tracker doesn't talk to your neighbour's. Test it with both on-screen micro:bits, then share it.

## Try at home

1. Play Rhino ranger. Your child is the rhino; you are the ranger in another room.
2. Your child reads the temperature in their room (or guesses: hot, warm or cold) and calls it out loudly.
3. You write it down. Swap rooms and repeat.
4. Talk about it: the micro:bit on a collar sends its reading by radio, like calling out, but without sound.
5. Find something at home that uses radio: a TV remote, a car key, a cellphone.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **No micro:bits?** The whole lesson works with the two on-screen micro:bits in one tab. Learners who want one micro:bit each on two phones can't connect them: radio stays on one device (for privacy and data costs). Two tabs on one device can talk with **Talk to my other tab**.
- **Big idea**: a radio message only arrives when both micro:bits use the **same group**. Group 8 versus 7 is the classic bug (CAPS C.4). This is how many **Internet of Things** devices work: a sensor sends readings to a receiver that acts on them (D.4, D.7).
- **Common problems**: nothing arrives (different groups, or micro:bit 2 not running: tap Run again); numbers scroll slowly (that's normal: the number scrolls before the next one is shown); real micro:bits don't talk (both need their own program and the same group; check the battery pack).
- **Link**: the rhino tracker collar map in Electronics shows the parts of a real collar (when the Electronics tab is published).
- **CAPS link**: Grade 7 Table 2-8 asks for radio between two micro:bits; Table 2-9 says schools may use one micro:bit, or two for radio.
