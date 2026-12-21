---
id: p2-pause-01
title: 'Pause before you send, and report without your name'
phase: 2
grades: [5, 6, 7]
mechanism: radio
history: "In 1982 Scott Fahlman suggested the first smiley, :-), so jokes in online messages wouldn't be taken the wrong way."
home_question: "Before you post or forward something about someone, what do you ask yourself?"
cyber: [cyberbullying, digital-footprint]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; loops, variables and if-then-else
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain why waiting before posting helps people make kinder choices
  - Use a loop to count down and a variable to remember what the program is waiting for
  - Send an anonymous report by radio and count reports on another micro:bit
concepts: [cyberbullying, digital footprint, report, anonymous, loop, variable]
safety:
  adult_help: false
  notes:
    - Use only made-up posts. Never share real photos, memes or messages about real people in class
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: pause-before-you-send
hardware: microbit
assessment:
  - I can explain why a 10-second pause can change what I post
  - I can follow the countdown loop and the `stage` variable
  - I can send a report that doesn't say who I am
  - I can say who I would tell if someone is being picked on online
prerequisites: [p2-radio-01]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A funny picture of a classmate is going round. Sending it on takes one tap, and once it's out you can't take it back: it becomes part of their **digital footprint**, and yours. Many people regret posts they made in a hurry.

In the starter program:

- **micro:bit 1 is your phone.** Press **A** to post: it counts down **10 seconds**, then asks **KIND?** Press **A** again to post it, or **B** to delete it.
- When you're not posting, **B** is a **report button**: it sends a report with no name to the teacher's micro:bit.
- **micro:bit 2 is the teacher's micro:bit.** It counts the reports and shows a duck when a post arrives.

Predict: what does micro:bit 2 show after two reports?

## Run

1. Tap **Run**. Press **A** on micro:bit 1 and watch the countdown. Then choose **B** (delete).
2. Post again, and this time press **A** at KIND?. What does micro:bit 2 show?
3. Press **B** twice on micro:bit 1 (not while posting). What does micro:bit 2 count?
4. **Two real micro:bits?** Download each program to its own board on your class's radio group. The teacher keeps micro:bit 2.

## Investigate

1. Find the `repeat 10` loop. What does each repeat do?
2. What are the two values of `stage`? How does button B know whether to delete or report?
3. Does the report say who sent it? Look at what micro:bit 1 sends.
4. Why might someone be more willing to report if their name isn't on it?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A 5-second countdown instead of 10 | | |
| Ask "TRUE?" as well as "KIND?" | | |
| The teacher's micro:bit beeps for each report | | |
| Button A+B on the teacher's micro:bit sets the count back to 0 | | |

## Make

As a class, agree on **three questions to ask before you post** (for example: Is it kind? Is it true? Would I want this posted about me?). Put them in your program, one after another. Then plan what happens after a report: who reads it, and what do they do?

Read the Cyber topic [Cyberbullying](/cyber/cyberbullying/) for ways to help someone who is picked on.

## Try at home

1. Ask: "Have you ever wished you could take back a message?" Share one of your own (grown-ups too).
2. Agree a family pause rule: wait 10 seconds and ask "Is it kind? Is it true?" before posting about anyone.
3. Talk about it: who could you tell if someone is being picked on online?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Class radio groups only** (CY-3): give the class one group number and keep it for the lesson.
- **Made-up posts only** (CY-5): never use real photos or messages about real people.
- **Anonymous reports**: the report is a number with no name. In class, agree what happens after reports so learners trust the button. Follow your school's safeguarding policy for any real concern a learner raises.
- **Big idea**: a short pause and a kind question change behaviour; reporting is easier when it's safe. This is the Book 2, chapter 6 rule (CY-0: final book text later).
- **Common problems**: B deletes instead of reporting (the program is still at KIND?; press A or B to finish first).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap on the teacher's micro:bit for each report.
