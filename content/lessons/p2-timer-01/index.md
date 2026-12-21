---
id: p2-timer-01
title: Build a race timer
phase: 2
grades: [7, 8, 9]
mechanism: radio
history: "Electric timing came to the Olympic Games in 1912, in Stockholm, alongside the officials' hand-held stopwatches."
home_question: "How does a timer know exactly when a race starts and stops?"
electronics: [microcontroller, radio-bluetooth, switch-fuse, timing-gate]
interests: [games, transport]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive numbers)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; R.7 create, test and run robot instructions; D.7 input, processing and output
  - subject: Mathematics (CAPS, Senior Phase)
    topic: Measurement - time; calculating with decimals (milliseconds and seconds)
duration_minutes: 60
cost_estimate_zar: 5
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: kitchen foil (a strip 30 cm long), qty: 1, part: kitchen-foil }
  - { item: crocodile leads, qty: 4, part: crocodile-lead, substitute: insulated wire twisted round the micro:bit's ring pins }
  - { item: sticky tape, qty: 1, part: sticky-tape }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain how a start gate and a finish gate measure a time with radio and one clock
  - Build a contact switch from foil and read it with a micro:bit pin
  - Work out a time in seconds from milliseconds
  - Explain why a loop that waits 20 ms can only time to about 1/50 s
concepts: [timing gate, contact switch, radio, running time, millisecond, accuracy]
safety:
  adult_help: false
  notes:
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
    - Tape the foil strips flat so nobody trips, and keep foil away from mains sockets and plugs
starter_program: race-timer
hardware: microbit
assessment:
  - I can explain why the finish gate, not the start gate, measures the time
  - I can build a foil switch and test it with a micro:bit pin
  - I can turn 12 345 milliseconds into seconds
  - I can explain why the block timer is good to about 1/50 s, and how to make it better
prerequisites: [p2-radio-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

At robot races a judge with a stopwatch can be a little late pressing start or stop. A **timing gate** does it for them: one gate at the start line, one at the finish.

In this lesson you build one with **two micro:bits**:

1. **micro:bit 1 is the start gate.** When the robot touches the foil on the start line, it sends a radio message.
2. **micro:bit 2 is the finish gate.** When the message arrives it notes the time on its own clock. When the robot touches the finish foil, it works out the run's time.

Tap **Open the starter program in the code editor** (near the end of this page). Look at both programs, but don't run them yet.

Talk with a partner:

- Why does only **one** micro:bit measure the time? What could go wrong if each gate used its own clock?
- `running time` counts **milliseconds**. How many milliseconds are in 1 second? In 12.5 seconds?
- What will micro:bit 2 show after a run?

## Run

1. Tap **Run**. Under micro:bit 1, touch **pin 0** (on screen, tap the pin). Watch micro:bit 2: its arrow means "the robot has started".
2. Count to three and touch **pin 0** under micro:bit 2. What time scrolls across? Was it close to 3 seconds?
3. Open the **serial** output under micro:bit 2. You'll see `time:` and the milliseconds: this is the line the judge app reads.
4. **Two real micro:bits?** Send micro:bit 1's program to one board and micro:bit 2's to the other. Join two foil strips to pin 0 and GND on each board with crocodile leads, 5 mm apart. Touch both strips at once with a piece of foil.

## Investigate

1. Find the block on micro:bit 2 that subtracts. Why does it take `start` away from `running time`?
2. Why does micro:bit 2 set `start` back to 0 after a run? What would happen if it didn't?
3. Open the **Python** tab for micro:bit 2. At the end of the loop you'll see `sleep(20)`: every time round, the micro:bit waits 20 ms. If the robot touches the foil just after a check, how late could the time be? What does that mean for two robots whose times are 0.01 s apart?
4. Press **A** on micro:bit 2 in the middle of a run. What happens, and when would a judge need it?

## Modify

Change **one** thing at a time and run after each change:

| Change | Prediction | What happened |
|---|---|---|
| Show the time in whole seconds instead of with decimals | | |
| Beep on micro:bit 2 when the robot starts | | |
| Use radio group 22 on **both** micro:bits | | |
| Use the light level instead of the foil: start when it gets darker than 50 | | |

Then open **Edit as Python** for both micro:bits and take out `sleep(20)` (the timing program for events does this). Why is the timer now good to about 1/100 s?

## Make

Run a race in your class: three robots (or three people walking a robot toy, or a rolling bottle), three runs each, timed with your gate and with a stopwatch at the same time. Make a table with both times for every run.

- Which method gives more similar times for the same robot? Why?
- Write a fair rule for your race: what happens if a robot misses the foil, or the gate doesn't see it?

Share your table and your rule.

## Try at home

1. Mark a start line and a finish line in a passage or the yard.
2. Your child runs; you time it with a phone stopwatch. Then swap.
3. Try it again and see if the two times are the same.
4. Talk about it: people start and stop a stopwatch a little late. A timing gate senses the runner crossing the line, so the time is fairer.
5. Your child explains where they would put the two gates.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Big idea**: two clocks are never exactly the same, so a timing system uses **one** clock and sends a message to mark the start. Radio is fast (about a millisecond), so the start gate tells the finish gate.
- **Accuracy**: the block program checks the pins every 20 ms or so, so times can be up to about 0.02 s late. The ready-made **timing gate** program (for competitions, CPT-4e) is the same idea in Python with no pause, good to 1/100 s. The judge app reads the finish gate over USB; the Electronics topic **Timing gate** explains how to set it up at an event.
- **Foil switches**: keep a 5 mm gap; a strip of foil taped under the robot's front closes it. If the gate never fires, check the crocodile clips are on pin 0 and GND.
- **No micro:bits?** The whole lesson works with the two on-screen micro:bits: tap pin 0 on each.
- **Maths link**: milliseconds to seconds (÷ 1 000), rounding to two decimal places, comparing times.
