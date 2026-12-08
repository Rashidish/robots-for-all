---
id: p2-python-08
title: Make your own function
phase: 2
grades: [7, 8, 9]
mechanism: functions
history: "Grace Hopper's team built one of the first libraries of reusable program parts in the early 1950s."
home_question: "What did your function do, and how many times did you use it?"
electronics: [microcontroller, led]
syllabus_links:
  - subject: Python pathway (enrichment beyond CAPS)
    topic: Stage 2 Edit - changing a working program in typed Python (python-pathway spec PY-2)
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Algorithms and coding - sequence, selection and repetition, carried from blocks into typed code (to confirm)
duration_minutes: 60
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All code editor, qty: 1 }
  - { item: BBC micro:bit with USB cable or 2 × AA battery pack, qty: 1, part: microbit, substitute: the on-screen micro:bit }
outcomes:
  - Make a function with `def` and call it
  - Give a function an input (a parameter) to change what it does
  - Explain why functions make a program shorter and easier to change
concepts: [function, def, parameter, argument, return, repeat]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in holders or the USB cable. Never use coin or button cells - they are very dangerous if swallowed
    - Never connect anything to a wall plug (mains electricity)
assessment:
  - I can make a function with def and call it from two places
  - I can give my function a parameter and use it
  - I can explain why my program is easier to change with a function
prerequisites: [p2-python-07]
next: p2-python-09
templates: []
starter_program: blink-three-times
track: python
stage: 2
program_checks: [{ check: runs }]
hardware: microbit
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

This program works, but it says the same thing many times. Read it. Talk with a partner:

- What happens when you press A? When you press B?
- How many lines are almost the same?
- If you wanted every blink to be faster, how many numbers would you have to change?

## Run

1. Tap **Run**. Press **A**, then **B**.
2. Was your prediction right?

## Investigate

1. A **function** is a set of lines with a name. Type this above `while True:`, at the start of the line:

   ```python
   def blink(picture):
       display.show(picture)
       sleep(300)
       display.clear()
       sleep(300)
   ```

2. Now replace four lines under button A with `blink(Image.HEART)`. Run it. Does A still blink?
3. `picture` is a **parameter**: a name for the input. What is the input when you write `blink(Image.SAD)`?
4. What happens if you call `blink` before the line with `def`? Try it and read the message.

## Modify

1. Use `blink` everywhere, so no blink is written out by hand. How many lines did you save?
2. Make every blink faster by changing one number.
3. Add a second parameter, `times`, and use `for _ in range(times):` inside the function, so `blink(Image.HEART, 3)` blinks three times.

## Make

Make a **signal light** with three functions of your own, for example `left()`, `right()` and `stop()`, each showing its own picture pattern. Buttons A, B and A+B call them. Keep every function short and give each a clear name.

## Try at home

1. Make up a dance move with three steps and give it a name, like "the wobble".
2. Now you only need to say "the wobble" instead of the three steps.
3. Make a dance: "the wobble, clap, the wobble, jump".
4. Add an input: "the wobble 3 times".
5. Talk about it: a function is a named set of steps you can use again and again.

## Teacher notes

- **Timing**: 10 min predict, 10 min run, 25 min investigate and modify, 15 min make and share.
- **Stage 2 (Edit)**: the editor opens in typed Python made from the starter blocks. The Blocks tab stays as a picture of where the program started; it does not change as learners type. The code keyboard bar, Finish the word and the friendly error messages help on a phone.
- **Order matters**: in Python a function must be made (`def`) before the line that uses it runs. Investigate 4 shows the friendly message for a name Python doesn't know yet.
- **Stage 2 ends here.** Stage 3 (Write) starts from almost empty files.
