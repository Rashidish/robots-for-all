---
id: p2-fall-01
title: A fall alarm that learns
phase: 2
grades: [6, 7, 8, 9]
mechanism: ai
history: "In 2007, smartphones began turning their screens when you turned the phone, using a tiny accelerometer inside."
home_question: "Who might a fall alarm help, and what should it do when it isn't sure?"
ai: [movement, testing-and-how-sure, bias-and-fairness]
electronics: [microcontroller]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Microcontrollers - sensors, conditions and outputs; testing a solution (2021 draft, to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone or tablet with the Robots For All AI Lab, qty: 1 }
  - { item: BBC micro:bit V2 and USB cable, qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
  - { item: 2 × AA battery pack for the micro:bit, qty: 1, part: battery-holder-insulated, substitute: keep the USB cable plugged in }
  - { item: cushion or folded jersey, qty: 1 }
outcomes:
  - Train an AI to tell a fall from sitting down and walking
  - Sound an alarm when the AI sees a fall, and let a person cancel it
  - Count missed falls and false alarms, and decide which matters more
concepts: [false alarm, missed fall, sure enough, cancel]
safety:
  adult_help: false
  notes:
    - Never fall or drop a person to test the alarm; tip the micro:bit gently onto a cushion from hand height
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
assessment:
  - I can train an AI to tell a fall from other moves
  - I can make the micro:bit sound an alarm that a person can cancel
  - I can count missed falls and false alarms
  - I can explain who should test a fall alarm before it is used
evidence:
  notes: required
  answer_sheet: optional
prerequisites: [p2-moves-01]
next: p2-collar-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Some older people and patients wear a fall alarm: if they fall and can't get up, it calls for help. You will make a model of one, using a micro:bit and a movement AI.

Predict: which is worse for a fall alarm, a **false alarm** (it beeps when nobody fell) or a **missed fall** (somebody fell and it stayed quiet)? Why?

## Run

1. Open **AI Lab → Teach it moves** ([/ai/move/](/ai/move/)). Make three groups: *fall*, *sit*, *walk*.
2. For *fall*, hold the phone and tip it quickly onto a cushion from hand height. For *sit*, lower it slowly. For *walk*, walk a few steps with it. Five examples each.
3. Train, test, and tap **Use it in code**.
4. **When the AI sees** *fall*: play a sound and show a cross. Button A cancels the alarm (clear the screen, stop the sound).

## Investigate

1. Download to the micro:bit. Tip it onto the cushion ten times, and sit-and-walk ten times. Count **missed falls** and **false alarms**.
2. Change **AI sure enough at** from 60 % to 90 %. What happens to each count?
3. Why does the alarm need a cancel button?
4. Read *Bias and fairness*: who would you need to test a real fall alarm with?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| *AI sure enough at* 90 % | | |
| Wait 5 seconds for a cancel before the alarm sounds | | |
| More examples of slow, gentle falls | | |
| A *lie still* group that also sounds the alarm | | |

## Make

Make the best fall alarm you can and write a one-page test report: what you tested, how many missed falls and false alarms, and what you would change before anyone wore it. Remember: a real medical alarm is tested with doctors, nurses and many different people.

## Try at home

Ask someone at home whether they know anyone who lives alone and might need help after a fall. Talk about what a good alarm should do, and what a person should still check.

## Teacher notes

- The micro:bit V2 has a speaker; on a V1, show a picture instead of a sound.
- The lesson is about trade-offs: fewer false alarms usually means more missed falls. Let groups argue which matters more.
- Never let learners test by falling themselves.
