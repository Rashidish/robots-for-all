---
id: p2-cheap-01
title: 'Too cheap alarm: when a price is a red flag'
phase: 2
grades: [10, 11, 12]
mechanism: lists
history: "In 1925 the con man Victor Lustig pretended to sell the Eiffel Tower to a scrap-metal dealer, who paid him a bribe."
home_question: "If a flat or a phone is much cheaper than everywhere else, what do we check before paying anything?"
cyber: [fake-rentals]
electronics: [microcontroller]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Builds on Grades 7-9 - variables, loops, conditions and lists (Book 3 is for Grades 10-12 and adults)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
outcomes:
  - Explain why a price far below the usual is a red flag for a fake rental or sale
  - Compare a value with thresholds worked out from an average
  - Use a list to step through examples
concepts: [threshold, average, list, condition, fake rental]
safety:
  adult_help: false
  notes:
    - Use the made-up prices in the program only. Never contact a real advert or landlord as part of the lesson
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: too-cheap-alarm
hardware: microbit
assessment:
  - I can explain why "too cheap" is a red flag
  - I can compare a price with half and four-fifths of the average
  - I can step through a list of prices with a button
  - I can say what I check before paying a deposit
prerequisites: [p2-double-01]
next: p2-lockbox-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A holiday flat that usually costs about R6 000 a month is advertised for R2 500. The "owner" is overseas and wants a deposit today, before you can see it. Prices far below the usual are how fake adverts get people to stop asking questions.

In the starter program (one micro:bit), the average price for the area is **R6 000**:

- **A** shows the next of three made-up prices: **5 800**, **2 500**, **6 400**.
- **B** checks it: ✔ for a normal price, **?** (confused) for a bit cheap, ✗ and an alarm for less than half the average.

Predict: what does **B** show for each price?

## Run

1. Tap **Run**. Check each price with **B**. Were you right?
2. What price is exactly the edge between ✔ and **?**? Between **?** and ✗?
3. **A real micro:bit?** Download the program and try it.

## Investigate

1. Find the two comparisons. What are `average ÷ 2` and `average × 0.8`?
2. Why does the program check "less than half" first?
3. A low price alone doesn't prove a scam, and a normal price doesn't prove it's real. What else is a red flag in the story? (Hint: overseas, deposit today, can't see it.)
4. Where could an honest average price come from?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A different area with an average of R4 000 | | |
| A fourth price that should give **?** | | |
| The alarm also checks a second number: 1 if you can see the flat first, 0 if not | | |
| Shows how far below the average the price is, as a percentage | | |

## Make

In groups, write two adverts for a flat, a phone or a car: one honest, one fake. Swap with another group. They find every red flag and say what they would check: see it in person, check the owner, never pay a deposit to someone you haven't met, pay only through a safe agent. Agree a class **before you pay** checklist.

Read the Cyber topic [Fake rentals](/cyber/fake-rentals/).

## Try at home

1. Find two adverts for the same kind of thing and compare their prices.
2. Make a family **before you pay** checklist (see it, check who owns it, never pay to someone you can't meet).
3. Agree who you ask before paying any deposit.
4. Talk about it: why do scammers say "pay today, someone else wants it"?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 10 min investigate, 5 min modify, 10 min make.
- **Made-up prices and adverts only** (CY-5); don't use real listings.
- **Big idea**: a threshold turns "feels too cheap" into a rule, but the real defence is checking before paying. This is the Book 3, chapter 6 rule (CY-0: final book text later).
- **Common problems**: **B** checks the wrong price (press **A** until the right one shows, then **B**).
