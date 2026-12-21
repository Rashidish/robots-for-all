---
id: p2-callback-01
title: 'Call back and two to approve'
phase: 2
grades: [10, 11, 12]
mechanism: radio
history: "Since the Cold War, launching a nuclear missile has needed two officers turning keys together: the two-person rule."
home_question: "If a message from the boss or a family member asks for an urgent payment, how do we check it's really them?"
cyber: [invoice-fraud, voice-cloning]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Builds on Grades 7-9 - variables, conditions and radio between micro:bits (Book 3 is for Grades 10-12 and adults)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain why an urgent payment request must be checked on a second channel you choose
  - Use two radio groups as two channels and switch between them
  - Need two people (two micro:bits) before a payment is approved
concepts: [call back, second channel, two-person approval, radio group, AND]
safety:
  adult_help: false
  notes:
    - Use made-up names, amounts and messages only. Never practise on a real payment system
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: call-back-and-approve
hardware: microbit
assessment:
  - I can explain why I call back on a number I already have, not the one in the message
  - I can switch a micro:bit between two radio groups
  - I can use an if block with AND so a payment needs a request and a confirmation
  - I can say who in my family or team checks a big payment with me
prerequisites: [p2-heartbeat-01]
next: p2-lookalike-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A voice note sounds exactly like the boss: "Pay this supplier R50 000 today, it's urgent, don't tell anyone." Voices can be copied and email accounts taken over. Two habits stop it: **call back** on a number you already have (a second channel), and **two to approve** (no one pays alone).

In the starter program:

- **micro:bit 1 is the real boss.** **A** sends the request `PAY` on radio group 22. **B** is the boss answering a call-back: it sends `OK` on group 23, then goes back to 22.
- **micro:bit 2 is the finance clerk.** A request shows **?**. **A** calls back: the clerk moves to group 23. **B** tries to pay: ✔ only if there was a request *and* a confirmation on the call-back line.

Predict: the clerk gets `PAY` and presses **B** straight away. What happens?

## Run

1. Tap **Run**. Press **A** on micro:bit 1, then **B** on micro:bit 2. What does the clerk show?
2. Now press **A** on micro:bit 2 (call back), then **B** on micro:bit 1 (the boss confirms), then **B** on micro:bit 2.
3. Two people pressed before the money moved. Who were they?
4. **Two real micro:bits?** Download each program to its own board. Use your class's two group numbers.

## Investigate

1. Why does the clerk ignore an `OK` that arrives on group 22? (Hint: who else could send it there?)
2. Find `line` on micro:bit 2. What does it remember, and why?
3. Find the **and** in the clerk's **B** button. What two things must be true?
4. In real life, what is "group 23"? Name three second channels you could use.

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A third micro:bit, a second clerk, must also press before ✔ | | |
| The clerk hangs up the call-back after 30 seconds | | |
| The request carries an amount, and amounts under R1 000 need only one person | | |
| A wrong `OK` (another word) shows a warning | | |

## Make

Write your team's **payment rule card** for a club, a school office or a small business: who may ask, which second channel you use, who the second approver is, and what you do under pressure ("urgent", "secret", "the boss is in a meeting"). Swap cards with another group and find one gap.

Read the Cyber topics [Invoice fraud](/cyber/invoice-fraud/) and [Voice cloning](/cyber/voice-cloning/).

## Try at home

1. Agree that any request for money by message or voice note gets a call back on the number you already have saved.
2. Choose who checks with you before a big payment.
3. Practise once: one person sends a pretend urgent request; the other calls back.
4. Talk about it: why do scammers say "urgent" and "don't tell anyone"?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Two class radio groups** (CY-3): give the class two numbers next to each other and keep them for the lesson.
- **Made-up names and amounts only** (CY-5).
- **Big idea**: a request and its check must travel on different channels, and no one moves money alone. This is the Book 3, chapter 3 rule (CY-0: final book text later).
- **For staff**: this is a ready-made 15-minute talk for a school office or a foundation's finance team.
- **Common problems**: the clerk shows ✗ after a call-back (the boss pressed **B** before the clerk pressed **A**, so the `OK` went past).
