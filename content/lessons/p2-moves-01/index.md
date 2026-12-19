---
id: p2-moves-01
title: Teach a micro:bit your moves
phase: 2
grades: [4, 5, 6, 7, 8, 9]
mechanism: ai
history: "In 2006, a games console came with a motion-sensing controller, and millions of people learned to play by waving their arms."
home_question: "What moves did your AI learn, and which two did it mix up?"
ai: [movement, what-ai-is, how-ai-learns, data-and-more-data]
electronics: [microcontroller]
interests: [games, music]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: Microcontrollers - input, process and output with a block programming interface (2021 draft, to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone or tablet with the Robots For All AI Lab, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 1, part: microbit, substitute: the phone on its own in the AI Lab }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Train an AI to tell two or three moves apart from examples
  - Test the AI on new moves and count how many it gets right
  - Use the AI's guess in a program with the when the AI sees blocks
concepts: [artificial intelligence, example, training, testing, how sure]
safety:
  adult_help: false
  notes:
    - Hold the phone firmly with both hands or use a wrist strap, and move gently; never throw or swing it
    - Power the micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
assessment:
  - I can give an AI good examples of each move
  - I can test my AI on new moves and say how many it got right
  - I can explain why the AI mixes up two moves
  - I can use the AI's guess to make the micro:bit show something
checks:
  - q: How does an AI learn to tell moves apart?
    choices: [From many examples of each move, By thinking about the moves, Someone types in every move]
    answer: 0
  - q: The AI got every training example right. What should you do next?
    choices: [Nothing, it works, Test it on new moves, Delete the examples]
    answer: 1
  - q: The AI mixes up shake and wave. What will most likely help?
    choices: [More and different examples of both moves, A brighter screen, Training it once more with the same examples]
    answer: 0
  - q: The AI says it is 95% sure. What does that mean?
    choices: [It is always right, It is very sure but can still be wrong, It is 95% finished]
    answer: 1
evidence:
  notes: required
  answer_sheet: optional
prerequisites: [p2-mcu-01]
next: p2-steps-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A phone knows how it is moving: inside it, a tiny **accelerometer** measures every push and tilt. The micro:bit has one too. An **AI** can learn to tell moves apart, but only from examples you give it.

You will teach it three moves: **still** (phone flat on the table), **shake**, and **wave** (slowly from side to side).

Predict on paper:

- How many examples of each move will the AI need before it gets them right?
- Which two moves will it mix up most?

## Run

1. Open the AI Lab: **AI Lab → Teach it moves** ([/ai/move/](/ai/move/)).
2. Make three groups: *still*, *shake*, *wave*. Give each group five examples: tap **Add**, then do the move.
3. Tap **Train**, then test: do each move and watch the bars show how sure the AI is.
4. Were your predictions right? Write down which moves it gets right and which it mixes up.

## Investigate

1. Do each move ten more times as a **test** and count how many the AI gets right. Write it as a score, for example 8 out of 10.
2. Ask a partner to do the moves. Does the AI still work for them? Why or why not?
3. Look at the bars when you do something in between, like a slow shake. What does the AI do when it isn't sure?
4. Read the AI topic *How AI learns* on this page. Which of your examples were the most useful?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| Five more examples of the move it mixes up most | | |
| Examples from a partner as well as from you | | |
| A fourth move: *tap* (tap the phone twice gently) | | |
| *AI sure enough at* 90 % instead of 60 % | | |

## Make

1. Tap **Use it in code**. The editor opens with your AI in the program.
2. Use **when the AI sees** blocks: show a different picture for each move (a dot for *still*, a lightning bolt for *shake*, a wave for *wave*).
3. **A real micro:bit?** Download the program, hold the micro:bit and do the moves. The micro:bit runs the AI by itself.
4. Write two sentences: what your AI is good at, and when it gets things wrong.

## Try at home

Show your family how the AI learns. Ask someone at home to do your three moves with the phone (gently, holding it with both hands). Does the AI work for them? Talk about why an AI needs examples from many different people.

## Teacher notes

- **Before and after:** the four checks above are done at the start and the end of the lesson (impact reporting). They are counted only, never named.
- **One phone is enough.** Groups of three or four can share one phone or tablet; the examples stay on that phone and are never uploaded.
- **Common trouble:** if every guess is the same move, the examples were too alike: ask for bigger, clearer moves.
- **Link to the course:** *AI and robotics with CAPS* (teacher courses) covers how to teach training and testing.
