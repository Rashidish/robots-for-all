---
id: p2-challenge-01
title: 'Challenge and answer: code words beat copied voices'
phase: 2
grades: [5, 6, 7]
mechanism: radio
history: "On D-Day in 1944, soldiers in the dark called the challenge 'Flash'; a friend had to answer 'Thunder'."
home_question: "If someone calls sounding just like a family member and asks for money, what do we ask them?"
cyber: [voice-cloning, passwords-and-code-words]
electronics: [microcontroller, radio-bluetooth]
interests: [home]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: C.1-C.4 algorithms, code, carry out and debug; conditions with AND
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Grade 7 robotics, Table 2-8 - radio between two micro:bits (set group; send and receive)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit and USB cable (optional), qty: 2, part: microbit, substitute: the two on-screen micro:bits in the code editor }
  - { item: 2 × AA battery pack for a micro:bit (optional), qty: 1, part: battery-holder-two-aa, substitute: a second USB cable }
outcomes:
  - Explain why a voice or a name alone doesn't prove who is calling
  - Use a challenge and answer so only someone who knows the code word passes
  - Use a variable so only an answer that comes after the question counts
concepts: [voice cloning, challenge, code word, radio, condition, AND]
safety:
  adult_help: false
  notes:
    - Make up a code word just for this lesson. Never use your family's real code word in class
    - Power each micro:bit only from its USB cable or a 2 × AA battery pack. Never use coin or button cells
starter_program: challenge-and-answer
hardware: microbit
assessment:
  - I can explain why a copied voice can fool people
  - I can ask a challenge and check the answer with an if block
  - I can explain why an answer must come after the question
  - I can say what my family will ask a caller who wants money or a code
prerequisites: [p2-whosent-01]
next: p2-pause-01
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

Computers can now copy a person's voice from a short recording. A scammer can phone sounding exactly like a coach, a parent or a friend: "It's me! I need you to send money now." The voice is not proof.

A **challenge and answer** is. You ask a question only your team knows the answer to. In the starter program:

- **micro:bit 2 is your team.** Press **A** to send the challenge `WORD?`.
- **micro:bit 1 is the caller.** It shows **?** when the challenge arrives. Button **A** answers `PAPAYA` (the real teammate knows the code word). Button **B** answers `IT IS ME` (a copied voice that doesn't know it).

Predict: what does micro:bit 2 show for each answer? What if the caller answers before being asked?

## Run

1. Tap **Run**. Press **A** on micro:bit 2 to challenge. Then press **A** on micro:bit 1.
2. Challenge again, and answer with **B**. What happens?
3. Now press **A** on micro:bit 1 *without* a challenge first. What does micro:bit 2 show? Why?
4. **Two real micro:bits?** Download each program to its own board on your class's radio group.

## Investigate

1. Find the `if` on micro:bit 2. It has **two** checks joined with **and**. What are they?
2. What does `asked` do? When is it set to 1, and when back to 0?
3. Why is an answer that arrives without a question treated as a trick? (Hint: someone could record the real answer and play it later.)
4. Compare this program with *Who sent this?* What is new?

## Modify

| Change | Prediction | What happened |
|---|---|---|
| A new code word on both micro:bits | | |
| A wrong answer plays a warning sound | | |
| After a wrong answer, the team doesn't trust any answer for 10 seconds | | |
| The challenge is a question with a number answer | | |

## Make

Play **Copied voice** in groups of three: a caller, a team and a "scammer" who heard the caller's voice but not the code word. The scammer tries to get the team to trust them. Then make your team's rule: *"If someone asks for money or a code, we ask …"*

Read the Cyber topic [Voice cloning](/cyber/voice-cloning/) and add a red flag to your class poster.

## Try at home

1. Choose a family challenge question and answer (not a birthday or a pet's name that others could find online).
2. Agree when to use it: any call or voice note asking for money, a code or to meet somewhere.
3. Practise once with a pretend call.
4. Talk about it: what do we do if the caller can't answer?

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 15 min investigate, 10 min modify, 15 min make and share.
- **Class radio groups only** (CY-3): give the class one group number and keep it for the lesson.
- **Made-up code words only** (CY-5): never ask learners to share their family's real challenge or answer.
- **Big idea**: a recording can copy a voice and even a past answer; a fresh question answered with a shared secret is much harder to fake. This is the Book 2, chapter 5 rule (CY-0: final book text later).
- **Common problems**: the team shows ✗ for the right word (it wasn't asked first, or the spelling and capitals differ).
- **Lookout rhino**: the [Lookout rhino](/lessons/p1-lookout-01/) bird can flap on a wrong answer.
