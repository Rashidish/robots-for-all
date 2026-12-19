---
id: p2-double-01
title: 'Double your money: too good to be true'
phase: 2
grades: [10, 11, 12]
mechanism: variables
history: "In 1920 Charles Ponzi promised 50% profit in 45 days, paying early investors with newer investors' money until it collapsed."
home_question: "If someone offers to double your money, or asks to pass money through your account, what do we say?"
cyber: [money-mules, fake-giveaways]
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
  - Explain why a scheme that promises guaranteed high returns pays early on and then disappears
  - Explain what a money mule is and why the mule carries the blame
  - Compare two strategies over 20 rounds with variables and conditions
concepts: [Ponzi scheme, money mule, guaranteed return, variable, condition]
safety:
  adult_help: false
  notes:
    - Play money only. Never put real money, airtime or data into a game or a scheme
    - If anyone offers you money to use your bank account, say no and tell an adult you trust
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: double-your-money
hardware: microbit
assessment:
  - I can explain why "guaranteed to double" is a red flag
  - I can follow two variables over many rounds in my program
  - I can explain what a money mule is and why it is a crime
  - I can say what I do if someone asks to use my bank account
prerequisites: [p2-lookalike-01]
next: p2-cheap-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

"Invest R10, get R20 back next week, guaranteed!" The first payments often arrive, to hook you and your friends. The money comes from the people who joined later. When new money slows, the scheme vanishes.

In the starter program you start with **R10** and play up to **20 rounds**:

- **A** puts everything into the *double your money* scheme.
- **B** keeps it in a savings account that adds **R1** a round.

Predict: after 20 rounds, which button gives you more money? What happens on round 4 of the scheme?

## Run

1. Tap **Run**. Press **A** three times. How do you feel about the scheme now?
2. Press **A** a fourth time. What happened to your money?
3. Restart and press **B** 20 times. How much do you have?
4. **A real micro:bit?** Download it and play against a friend.

## Investigate

1. Find `scheme` and `round`. What do they remember?
2. Which block decides that the scheme vanishes, and when?
3. In a real scheme nobody knows the round it collapses. Why do the first people who joined often tell others it works?
4. **The money trail**: the scheme asks the winners to "help" by receiving money and passing it on. Draw the trail from the victims to the scammer. Whose name is on the bank account in the middle?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| The scheme vanishes on a random round from 2 to 8 | | |
| Savings add 5% a round instead of R1 | | |
| Shows the round number before the money | | |
| A third button choice: keep half in savings, half in the scheme | | |

## Make

**The money trail** (unplugged): five people stand in a line holding cards: *victim*, *mule*, *mule*, *scammer abroad*, *police*. Pass a paper "R5 000" along. When it reaches the scammer, the police can only follow the names they can see: the mules. Talk about why "just let me use your account" is a crime, and write the class rule.

Read the Cyber topics [Money mules](/cyber/money-mules/) and [Fake giveaways](/cyber/fake-giveaways/).

## Try at home

1. Look at an investment or "giveaway" advert together. Find the red flags: guaranteed, fast, secret, "tell your friends".
2. Agree: nobody in the family lets anyone else use their bank account, card or banking app.
3. Agree who you tell if someone offers money for that.
4. Talk about it: why do schemes pay the first people?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min money trail.
- **Play money only** (CY-5).
- **Big idea**: guaranteed high returns don't exist; the early winners are paid with later victims' money, and the people who pass money on are the ones caught. This is the Book 3, chapter 5 rule (CY-0: final book text later).
- **Care**: some learners' families may have lost money to a scheme. Keep it about how schemes work, never about who fell for one.
- **Common problems**: nothing happens on **A** after round 4 (the scheme is gone; that's the point).
