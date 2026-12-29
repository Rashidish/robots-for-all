---
id: p3-python-04
title: A rhino tracker collar in Python
phase: 3
grades: [7, 8, 9]
mechanism: radio
art: mpho
history: "In the 1960s the Craighead brothers fitted grizzly bears in Yellowstone with some of the first radio tracking collars."
home_question: "What did the collar send to the ranger, and what did the ranger's micro:bit do with it?"
electronics: [microcontroller, temperature-sensor, motion-sensor, radio-bluetooth, buzzer-speaker, battery-pack]
interests: [animals, nature]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 4 Build - a whole project in Python from a plan (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - plan, write, test and improve a program for a real problem (to confirm)
duration_minutes: 120
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Plan and build a whole project in Python with two micro:bits
  - Send sensor readings by radio and act on them
  - Test the project, improve it and present it
concepts: [project, plan, sensor, radio, alert, test, present]
safety:
  adult_help: false
  notes:
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
    - Don't heat a micro:bit to test the temperature. Hold it in your hand or leave it in the sun for a minute, never near a flame, stove or heater
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can plan a project with two micro:bits as numbered steps
  - I can send a sensor reading by radio and show it on the other micro:bit
  - I can make an alert when a reading is too high or the rhino runs
  - I can present my project and say what I would improve
prerequisites: [p3-python-03]
next: null
templates: []
starter_program: tracker-collar
program_checks: [{ check: runs }]
hardware: microbit
track: python
stage: 4
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

**The problem**: rangers protect rhinos from poachers. A collar on the rhino sends readings to the ranger's base: the temperature, and whether the rhino has started to run. The base warns the ranger when something is wrong.

The first micro:bit is the **collar**; the second is the **ranger's base**. Plan on paper first:

- What should the collar send, and how often? (Sending less often saves the battery.)
- `accelerometer.was_gesture("shake")` is `True` when the micro:bit has been shaken. How could it tell you the rhino is running?
- What should the base show for each message, and when should it sound an alarm?

## Run

Build the project from your plan, one part at a time, and test each part before the next:

1. **Collar**: every two seconds, send the temperature: `radio.send(str(temperature()))`.
2. **Base**: show each temperature it receives.
3. **Collar**: when it is shaken, send "run" at once.
4. **Base**: when "run" arrives, show a warning picture and play a sound with `music.play(music.BA_DING)`.

Tap **Run**. In the simulator, change the temperature and shake the collar micro:bit, and watch the base. Look at the **Checks**.

## Investigate

1. The base gets numbers and words. How does your program tell them apart?
2. What happens if the collar is out of range? How would the ranger know?
3. How many messages does the collar send in an hour? Could it send fewer?

## Modify

1. Make the base warn the ranger if **no** message has arrived for ten seconds (the collar might be broken or out of range).
2. Show the highest temperature of the day when A is pressed on the base.

## Make

Finish your tracker, test it with a partner walking the collar around the classroom, and **present** it: show your plan, the code, what went wrong and how you fixed it. This is the last lesson of the Python pathway.

## Try at home

1. Ask your family: why do rangers need to know where rhinos are?
2. Find out one thing about rhino protection in South Africa.
3. Draw your collar and the ranger's base, with arrows for the messages between them.
4. Talk about it: what other animals or things could a tracker like this help to protect?

## Teacher notes

- **Timing**: two lessons. 20 min plan, 50 min build and test, 30 min modify, 20 min presentations.
- **Stage 4 (Build)**: two empty files and the problem. Ask each pair for a plan before they type; mark the plan as well as the program. The helper explains errors but does not write the project.
- **On screen**: use the simulator's temperature control and its shake gesture on the collar micro:bit.
- **Certificate**: finishing the four stage 4 lessons leads to the *Python with micro:bit* certificate (python-pathway PY-7).
- **What a working program needs** (no full answer here, so learners do the writing; the helper will not write it either): **collar**: radio on and a group; in a loop, `radio.send("run")` when `accelerometer.was_gesture("shake")`, `radio.send(str(temperature()))`, then `sleep(2000)`. **Base**: the same group; in a loop, `message = radio.receive()`; "run" shows a warning and plays `music.BA_DING`; any other message that is not `None` is a temperature to show. The *Rhino collar* starter (blocks) is the teacher's answer key.
- **Real collars**: real ones use GPS and long-range radio or satellites; the micro:bit shows the idea in a classroom.
