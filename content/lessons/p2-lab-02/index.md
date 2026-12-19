---
id: p2-lab-02
title: Build a doorbell
phase: 2
grades: [5, 6]
mechanism: switch
history: "Joseph Henry built one of the first electric bells in 1831: an electromagnet pulled a bar that struck a bell."
home_question: "What happens inside a doorbell when you press the button?"
electronics: [button, buzzer-speaker, battery-pack]
interests: [home, music]
syllabus_links:
  - subject: Natural Sciences and Technology
    topic: Energy and change - switches open and close a circuit (Grade 6 Term 3; to confirm against CAPS)
  - subject: Natural Sciences and Technology
    topic: Systems for solving problems - a circuit with a switch (Grade 6 Term 3; to confirm against CAPS)
duration_minutes: 45
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab, qty: 1 }
  - { item: "real parts (optional): 3 × AA battery holder, active buzzer module, push button, breadboard, jumper wires", qty: 1, substitute: the on-screen lab only }
outcomes:
  - Explain the difference between an open and a closed circuit
  - Use a push button to control when a buzzer sounds
  - Draw the circuit as a circuit diagram
concepts: [open circuit, closed circuit, push button, buzzer, input, output]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in a holder. Never use coin or button cells, and never mains electricity
    - Real buzzers are loud. Keep them away from ears and test them quietly
lab: lab-doorbell
hardware: none
evidence:
  circuit: required
  notes: optional
assessment:
  - I can explain what an open circuit and a closed circuit are
  - I can build a doorbell that sounds only while the button is pressed
  - I can find the button and buzzer in a circuit diagram
prerequisites: [p2-lab-01]
next: p2-lab-03
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

A **doorbell** only rings while someone presses the button. Open the lab below. Here a buzzer is joined straight to the battery pack.

Talk with a partner:

- When will this buzzer stop? Is it a good doorbell?
- Where in the circuit would you put a button? Does it matter which side?

## Run

1. Look at **What's happening** and **In your circuit**. Is the buzzer sounding?
2. Tap **Circuit diagram**. Find the buzzer symbol and the cells.
3. Look at the **Challenge** box. Which check is not met yet?

## Investigate

1. A **push button** has two legs. Pressed, it joins them: the circuit is **closed** and current flows. Let go, and the gap opens again: the circuit is **open**.
2. Put a **Push button** on the board where it joins nothing yet. Tap it (**Choose**) and press it: nothing changes. Why not?
3. A circuit is a loop. Follow it with your finger: from + through the buzzer and back to −. Where could you break the loop?

## Modify

1. Remove the wire from the + rail to the buzzer.
2. Wire the + rail to one leg of the button, and the button's other leg to the buzzer's + leg. (One leg per row: a part's two legs in the same row are joined by the board and do nothing.)
3. Press and let go of the button. Watch the **Challenge** box.
4. Put the button on the other side of the buzzer, between the buzzer's − leg and the − rail. Does the doorbell still work? Why?

## Make

Design a **quiet-room alarm**: two push buttons, one at each door, and one buzzer. Either button rings it. Draw your plan first, then build it, test both buttons and hand it in. Then make it **stricter**: the buzzer sounds only when both buttons are pressed together. How did you change the wires?

## Try at home

1. Find switches and buttons at home: light switches, a kettle, a remote, a doorbell.
2. Ask your child: which ones stay on (a switch) and which ones work only while pressed (a push button)?
3. Your child shows you with their hands how a button closes the gap in a circuit.

## Teacher notes

- **Timing**: 10 min predict, 10 min run and investigate, 15 min modify, 10 min make and share.
- **Big idea**: a switch or button **opens and closes** the loop. The position in the loop does not matter in a simple series circuit: there is only one path.
- **Make**: two buttons side by side (each joining + to the buzzer) are in **parallel** (either one works, an OR). Two buttons one after the other are in **series** (both are needed, an AND). This is a first look at logic used in coding later.
- **The board**: a part's two legs in the same row are joined by the board's strip. Many first mistakes are this; the list under the board says where each leg is.
