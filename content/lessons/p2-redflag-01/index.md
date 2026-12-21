---
id: p2-redflag-01
title: 'Red-flag counter: is this giveaway real?'
phase: 2
grades: [4, 5, 6]
mechanism: variables
history: "In 1920 Charles Ponzi promised investors 50% profit in 45 days; his scheme collapsed within a year."
home_question: "What are three red flags that a prize or giveaway is a scam?"
cyber: [fake-giveaways]
electronics: [microcontroller]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; events, variables and if-then decisions
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 1, part: microbit, substitute: the on-screen micro:bit in the code editor }
outcomes:
  - Name three red flags of a fake giveaway
  - Count answers in a variable and decide with if-then-else
  - Explain why more red flags means more danger
concepts: [red flag, giveaway, variable, counter, if-then-else]
safety:
  adult_help: false
  notes:
    - Use the made-up messages in this lesson. Never open, answer or click a real giveaway message to test it
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: red-flag-counter
hardware: microbit
assessment:
  - I can name three red flags of a fake giveaway
  - I can explain how the variable `flags` counts my answers
  - I can follow the if-then-else that chooses the face
  - I can say what to do when a giveaway looks too good to be true
prerequisites: [p2-button-01]
next: p2-beacon-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A message says: **"You've won a new phone! Claim it in the next hour. Just send the code we sent you."** Is it real?

Lookouts check for **red flags**. The micro:bit asks three questions; you press **A** for *yes* and **B** for *no*:

1. Does it promise something free, a prize or easy money?
2. Does it rush you ("only today", "in the next hour")?
3. Does it ask for a code, money, a password or your details?

After the third answer the micro:bit shows a **happy face** (no red flags), a **confused face** (one red flag: be careful) or a **cross** (two or more: it's a scam, don't answer).

Tap **Open the starter program in the code editor**. Before you run it, predict: which face will the message above get?

## Run

1. Tap **Run**. The micro:bit shows **1**, the first question.
2. Answer the three questions for the message above. Was your prediction right?
3. Try these made-up messages too:
   - "Your teacher says the trip is on Friday." (from your teacher's usual number)
   - "Free data for everyone! Forward to 10 friends."
   - "Congratulations, you won R5 000. Pay R200 to collect it today."

## Investigate

1. Which variable counts the red flags? Which counts the questions?
2. Find the `if` that chooses the face. What face do you get with exactly one red flag?
3. Buttons A and B both run almost the same blocks. What is the one difference?
4. What happens after the face is shown? Why does the program set `flags` and `q` back?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Ask four questions instead of three | | |
| Two red flags already shows a cross: make it three | | |
| Play a warning sound with the cross | | |
| Show how many red flags there were | | |

## Make

Write your own fourth red-flag question (for example "Is it from someone you don't know?") and add it to the program. Test it with three made-up messages from your group. Read the Cyber topic [Fake giveaways](/cyber/fake-giveaways/) for more red flags.

## Try at home

1. Look at an advert or a message together (a real one you already know is fine, but don't click anything).
2. Ask the three questions from the lesson. Count the red flags on your fingers.
3. Talk about it: what would you do if a message had two or more red flags?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 10 min investigate, 5 min modify, 10 min make and share.
- **Made-up messages only** (CY-5): never ask learners to bring real scam messages from a phone.
- **Big idea**: one red flag means slow down; two or more means stop. The counter is a simple scoring algorithm, like the ones real spam filters use.
- **Common problems**: the number scrolls slowly (wait for it to finish before pressing again); the face shows too early (check `q > 3`).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap with a servo on a cross.
