---
id: p2-scam-01
title: Build a scam detector
phase: 2
grades: [5, 6, 7, 8, 9]
mechanism: ai
history: "In 2002, a widely read essay showed that counting the words in emails could filter out most junk mail automatically."
home_question: "What words made your scam detector say scam, and did it ever get it wrong?"
ai: [words, bias-and-fairness, when-not-to-trust-ai, fake-pictures-videos-voices]
cyber: [one-time-codes, fake-giveaways]
electronics: []
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: Online safety and data - recognising unsafe messages (2021 draft, to confirm)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All AI Lab, qty: 1 }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Train a word AI to sort made-up messages into scam and safe
  - Find which words push the AI towards scam
  - Explain why a scam detector can be fooled, and what people still need to check
concepts: [word model, scam, false alarm, missed scam]
safety:
  adult_help: false
  notes:
    - Use only made-up messages; never copy in real messages with names, numbers or codes
    - Never reply to, call back or tap a link in a real message that might be a scam; tell a trusted adult
assessment:
  - I can train a word AI on scam and safe messages
  - I can name words that make my AI say scam
  - I can find a message that fools my AI
  - I can say what a person should check that the AI can't
evidence:
  notes: required
  answer_sheet: optional
prerequisites: [p2-moves-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Scam messages often use the same words: *urgent*, *prize*, *code*, *click*, *pay now*. A word AI counts which words appear in each kind of message.

Predict: if you write "You have won a prize, send me the code", what will a scam detector say? And "Your soccer practice moved to 4 o'clock"?

## Run

1. Open **AI Lab → Words** ([/ai/words/](/ai/words/)) and choose the scam detector example, or make two groups yourself: *scam* and *safe*.
2. Type at least six made-up messages for each group. Never copy real ones.
3. Train it, then test it with new messages you make up.

## Investigate

1. Which words seem to push the AI towards *scam*? Test them one at a time.
2. Write a **safe** message that the AI calls *scam* (a **false alarm**). Why did it happen?
3. Write a **scam** message that the AI calls *safe* (a **missed scam**). What did you change?
4. Read *One-time codes* and *Fake giveaways* in the Cyber library. What do scammers do that no word list can catch?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Six more safe messages that use the word *code* (school code, dress code) | | |
| A scam with no scam words in it | | |
| Messages in another language you speak | | |
| A third group: *advert* | | |

## Make

Swap detectors with another group and try to fool theirs (with made-up messages only). Then write a poster rule for your class: *"Even if a detector says safe, never share a code, never …"*

## Try at home

Ask someone at home which messages they think are scams, and why. Show them how your detector decides. Agree on one family rule, for example: we never share a one-time code with anyone.

## Teacher notes

- Words typed into the trainer stay in the page and are never stored or sent (AI-9).
- The point of the lesson is the limits: a word AI learns from the words, not from the trick, so a person must still check.
- Link to the Cyber library for the talk kit and red flags.
