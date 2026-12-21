---
id: p2-learner-01
title: A robot that learns a maze
phase: 2
grades: [6, 7, 8, 9]
mechanism: ai
history: "In 1950, Claude Shannon built a robot mouse called Theseus that learned its way through a maze by trying."
home_question: "How did your robot learn the maze, and how is that like you learning something new?"
ai: [how-ai-learns, robots-and-ai-together, testing-and-how-sure]
electronics: []
interests: [games]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms - searching and solving problems step by step (2021 draft, to confirm)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All AI Lab, qty: 1 }
  - { item: paper and a pencil, qty: 1, part: paper }
outcomes:
  - Compare a computer searching for the shortest way with a robot learning by trying
  - Change the rewards and predict how the robot's learning changes
  - Explain why a learning robot needs many tries and a safe place to practise
concepts: [search, reward, learning by trying, rounds]
safety:
  adult_help: false
  notes:
    - Take a break from the screen every 20 minutes; the maze works just as well on paper
assessment:
  - I can find the shortest way through a maze and count its steps
  - I can explain how the robot learns from points
  - I can change the rewards and say what changed
  - I can say why a real robot should learn in a safe place first
evidence:
  notes: required
  answer_sheet: optional
prerequisites: [p2-maze-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

There are two ways to get through a maze. A computer can **search**: try every way on a map and keep the shortest. A robot without a map can **learn by trying**: it gets points for reaching the star, loses points for bumping into walls, and slowly learns which moves pay off.

Predict: how many tries will the robot need before it finds a good way? 5? 20? 100?

## Run

1. Open **AI Lab → Robots that learn** ([/ai/robots/](/ai/robots/)).
2. On **Search**, tap **Search** and count the steps of the shortest way. Draw it on paper.
3. On **Learn**, tap **Try 1 round** a few times, then **Try 20 rounds**. Watch the score chart.
4. Were you right about how many tries it needs?

## Investigate

1. What does the robot do in the first rounds? Why?
2. Look at the score chart: when does it stop getting better?
3. Tap walls on the grid to change the maze. What does **Search** do? What does the learning robot have to do?
4. Read *How AI learns*: how is learning by trying different from learning from examples?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A bigger reward for reaching the star | | |
| A bigger penalty for bumping a wall | | |
| A small penalty for every step | | |
| **Forget**, then a new maze | | |

## Make

Design the hardest maze you can that still has a way through. Swap with a partner: who finds the shortest way first, you with paper or their learning robot? Write three sentences: when is searching better, when is learning better, and why a real robot should learn in a safe place first.

## Try at home

Teach someone at home a simple game with points (for example, tossing a ball into a bucket from further and further away). Talk about how points help you learn, just like the robot.

## Teacher notes

- The maze learner is the same idea as how some robots and game-playing AIs learn: rewards and many tries.
- Works without a micro:bit; the paper maze in Predict works without a device.
- Prerequisite: the maze lesson from Phase 2, so learners already know mazes in code.
