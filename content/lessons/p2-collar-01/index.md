---
id: p2-collar-01
title: A rhino collar that knows grazing from running
phase: 2
grades: [5, 6, 7, 8, 9]
mechanism: ai
art: mpho
history: "In the early 1960s, scientists in the United States first tracked wild grizzly bears with radio collars."
home_question: "How could a collar tell grazing from running, and why would a ranger want to know?"
ai: [sensors, data-and-more-data, robots-and-ai-together]
electronics: [microcontroller]
interests: [animals, nature]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: Microcontrollers - sensors and outputs; solving a real problem (2021 draft, to confirm)
  - subject: Natural Sciences and Technology (CAPS, Intermediate Phase)
    topic: Life and living - animals and their habitats
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone or tablet with the Robots For All AI Lab, qty: 1 }
  - { item: BBC micro:bit V2 and USB cable, qty: 1, part: microbit, substitute: the phone on its own in the AI Lab }
  - { item: 2 × AA battery pack for the micro:bit, qty: 1, part: battery-holder-insulated, substitute: keep the USB cable plugged in }
  - { item: toy animal or a cardboard rhino head, qty: 1, part: cardboard-box, substitute: hold the micro:bit like a head in your hand }
  - { item: elastic band to make a collar, qty: 1 }
outcomes:
  - Train an AI on three animal behaviours from movement readings
  - Show each behaviour on the micro:bit and count running alerts
  - Explain how collars and AI help rangers protect rhinos
concepts: [sensor readings, behaviour, alert, conservation]
safety:
  adult_help: false
  notes:
    - Move the toy animal by hand on a table; don't run with the micro:bit in a crowded room
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
assessment:
  - I can train an AI on grazing, walking and running movements
  - I can make the micro:bit show and count each behaviour
  - I can say why a running alert could help a ranger
  - I can say what a collar AI could get wrong
evidence:
  notes: required
  photos: { min: 0, max: 2, shots: [working] }
  answer_sheet: optional
prerequisites: [p2-moves-01]
next: p2-recycle-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

In South African reserves, some animals wear collars with movement sensors. If a rhino suddenly runs, it may be frightened, perhaps by poachers, and rangers want to know quickly.

You will put a micro:bit collar on a toy rhino and teach an AI three behaviours: **grazing** (head down, small slow moves), **walking** and **running**.

Predict: which two behaviours will the AI mix up most?

## Run

1. Fix the micro:bit to the toy's neck with an elastic band, and connect it.
2. Open **AI Lab → Teach it with sensors** ([/ai/sensors/](/ai/sensors/)). Make three groups: *grazing*, *walking*, *running*.
3. Move the toy by hand on the table: five examples of each. Train and test.
4. Tap **Use it in code**. Show a different picture for each behaviour, and count *running* in a variable *alerts*.

## Investigate

1. Which readings changed most between grazing and running? (Watch the readings as you move.)
2. Test with a partner moving the toy. Does the AI still work? Why or why not?
3. A real rhino also lies down and rolls in mud. What would your AI say? What examples would it need?
4. Read *Data and more data*: why would a real collar need examples from many rhinos?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A fourth behaviour: *lying down* | | |
| *AI sure enough at* 80 % | | |
| Only count *running* if it lasts 3 seconds | | |
| More examples from a partner | | |

## Make

Design the collar for rangers: draw where the micro:bit, battery and case go, and write what the collar sends and when. Present it in one minute: what it does, what it gets wrong, and how you'd test it.

## Try at home

Watch an animal at home or outside (a dog, cat, chicken or bird) for two minutes. List the behaviours you see. Which would be easy for a collar AI to tell apart, and which hard?

## Teacher notes

- Real collars send data by radio; here the micro:bit shows it on its screen.
- Link to Life Sciences and conservation: rhino protection is a South African story learners know.
- Keep the poaching discussion age-appropriate and focused on how people protect animals.
