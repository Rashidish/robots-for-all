---
id: p2-lookalike-01
title: 'Spot the difference: look-alikes and check digits'
phase: 2
grades: [10, 11, 12]
mechanism: data
history: "Since 1970 the ISBN on every book has ended in a check digit that catches most single typing mistakes."
home_question: "When a company says its banking details have changed, how do we check before paying?"
cyber: [invoice-fraud]
electronics: [microcontroller]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Builds on Grades 7-9 - variables, loops, conditions and lists (Book 3 is for Grades 10-12 and adults)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
outcomes:
  - Spot look-alike email and web addresses that differ by one character
  - Explain how a check digit catches a typing mistake in an account number
  - Work out a check digit with a loop, remainder and whole-number division
concepts: [look-alike, check digit, remainder, loop, data checking]
safety:
  adult_help: false
  notes:
    - Use the made-up account numbers in the program only. Never type real account or card numbers into the code editor
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: check-digit
hardware: microbit
assessment:
  - I can find the one changed character in a look-alike address
  - I can work out a check digit by hand and with my program
  - I can explain which mistakes a simple check digit misses
  - I can say how I check changed banking details before paying
prerequisites: [p2-callback-01]
next: p2-double-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

An email arrives: "Our banking details have changed. Please pay the new account." The address looks right, but one letter is different: *rn* instead of *m*, a zero instead of an O, *.co* instead of *.co.za*. Scammers rely on us reading quickly.

Computers check numbers with a **check digit**: the last digit is worked out from the others, so most typing mistakes give the wrong answer. In the starter program (one micro:bit), the last digit must equal the sum of the other four digits, counting only the units.

- **A** shows the next of three made-up account numbers: `52108`, `52109`, `51208`.
- **B** checks it: ✔ or ✗.

Predict: which of the three numbers pass? Work it out on paper first.

## Run

1. Tap **Run**. For each number, press **B**. Were your predictions right?
2. `51208` has two digits swapped compared to `52108`. Did the check catch it? Why not?
3. **A real micro:bit?** Download the program and try it.

## Investigate

1. Find `check` and `rest`. What does **remainder of account ÷ 10** give? What does **floor of account ÷ 10** give?
2. The **repeat 4** loop takes one digit off `rest` each time. Trace it for `52108`.
3. Why can't a sum notice swapped digits? (Hint: 2 + 1 = 1 + 2.)
4. Look-alike addresses don't break any check digit. What has to check them instead?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Your own made-up account number that passes | | |
| Weights: multiply the digits by 1, 2, 3, 4 before adding (does `51208` still pass?) | | |
| A fourth number with one digit mistyped | | |
| Shows how many of the three numbers pass | | |

## Make

**Spot the difference** race: your teacher hands out a sheet of ten made-up addresses and account numbers, some with one change. Find them and say how you found each one. Then write a rule for anyone in a school office: *"When banking details change, we …"* (call back on the number we already have; two people check).

Read the Cyber topic [Invoice fraud](/cyber/invoice-fraud/).

## Try at home

1. Look at an old email from a company you trust. Write its exact address.
2. Write three look-alikes by changing one character each; see if your family spots them.
3. Agree: we never pay new banking details from an email or message alone; we call back on the number we already have.
4. Talk about it: what makes a look-alike hard to spot on a phone screen?

## Teacher notes

- **Timing**: 10 min predict, 15 min run and trace, 15 min investigate, 10 min modify, 10 min make.
- **Made-up numbers only** (CY-5): never real accounts, cards or company addresses; invent the look-alikes for the race.
- **Big idea**: computers catch typing mistakes with check digits; people catch deliberate look-alikes by slowing down and checking on another channel. This is the Book 3, chapter 4 rule (CY-0: final book text later).
- **Extension**: real bank account and card numbers use stronger checks (weighted sums such as the Luhn check); weights catch most swaps.
