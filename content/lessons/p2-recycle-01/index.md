---
id: p2-recycle-01
title: A recycling sorter that learns
phase: 2
grades: [6, 7, 8, 9]
mechanism: ai
history: "In 1971, the state of Oregon in the United States began paying people a refund for returning drink containers to be recycled."
home_question: "Which rubbish at home can be recycled, and how could a machine tell them apart?"
ai: [sensors, data-and-more-data, ai-at-home-school-work]
electronics: [microcontroller]
interests: [home, nature]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Microcontrollers - sensors and decisions; solving a real problem (2021 draft, to confirm)
  - subject: Natural Sciences (CAPS, Senior Phase)
    topic: Matter and materials - properties of materials (magnetic, letting light through)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone or tablet with the Robots For All AI Lab, qty: 1 }
  - { item: BBC micro:bit and USB cable, qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
  - { item: clean recycling - a steel food tin, an aluminium drink can, a plastic bottle, a piece of cardboard, qty: 1, substitute: any clean, empty containers from home }
outcomes:
  - Use a micro:bit's magnet and light sensors to tell materials apart
  - Train an AI to sort four kinds of recycling
  - Find which material the sorter mixes up and explain why from the readings
concepts: [material, magnetic, light, sensor readings, sorting]
safety:
  adult_help: true
  notes:
    - Use clean, empty containers only, and check tins for sharp edges with an adult first; never use broken glass
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
assessment:
  - I can say which sensor readings change for each material
  - I can train an AI to sort four kinds of recycling
  - I can explain why the sorter mixes up two materials
  - I can say how sorting recycling helps
evidence:
  notes: required
  answer_sheet: optional
prerequisites: [p2-moves-01]
next: p2-learner-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Recycling plants sort tins, cans, plastic and paper with machines: magnets pull out steel, and cameras and lights spot plastics. A micro:bit has a **magnet sensor** (the compass) and a **light sensor** (the screen).

Predict: which material will move the magnet reading most? Which will block the most light?

## Run

1. Connect the micro:bit and open **AI Lab → Teach it with sensors** ([/ai/sensors/](/ai/sensors/)).
2. Make four groups: *steel tin*, *aluminium can*, *plastic*, *cardboard*.
3. For each example, hold the item against the back of the micro:bit (near the compass) with the screen facing a window or light. Five examples each, turning the item a little each time.
4. Train, test and tap **Use it in code**. Show a different letter for each group: S, A, P, C.

## Investigate

1. Watch the readings: which material changes the magnet reading? Why only that one?
2. Which two materials does the AI mix up? Look at their readings and explain.
3. Test in a darker corner. What happens, and why?
4. Read *Data and more data*: what examples would a real sorting plant need?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Examples in two different rooms (bright and dim) | | |
| A fifth group: *glass jar* (with an adult, never broken) | | |
| Show *?* when the AI is not sure enough | | |
| Only the magnet reading: can it still sort? | | |

## Make

Build a cardboard sorting station: a slot to hold each item against the micro:bit, and four bins. Sort ten mixed items and count how many it got right. Write what you would add to sort better (another sensor, more examples, a person checking).

## Try at home

Sort the rubbish at home for one day: tins, cans, plastic, paper and the rest. Find out together where your nearest recycling drop-off or collection is.

## Teacher notes

- Steel tins are magnetic; aluminium cans and plastic are not. The light reading depends on the room, so encourage examples in different light.
- Washing the items first matters for hygiene and for real recycling.
- Link to Natural Sciences: properties of materials.
