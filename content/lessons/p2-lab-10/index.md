---
id: p2-lab-10
title: Drive a motor with a motor driver
phase: 2
grades: [9]
mechanism: motor
history: "In 1888 Nikola Tesla patented an AC motor; today small DC motors in robots are switched by driver chips."
home_question: "Why can't a tiny computer chip turn a motor on by itself?"
electronics: [microcontroller, motor-driver, dc-motor, battery-pack]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: Robotics - actuators and motor control; the microcontroller controls, a driver powers (Grade 9; to confirm against CAPS)
  - subject: Technology
    topic: Systems and control - electrical systems and control (Grade 9; to confirm against CAPS)
duration_minutes: 55
cost_estimate_zar: 0
parts:
  - { item: phone, tablet or computer with the Robots For All electronics lab and code editor, qty: 1 }
  - { item: "real parts (optional): micro:bit with an edge-connector breakout, motor driver board, small hobby motor, 3 × AA battery holder, jumper wires", qty: 1, part: motor-driver, substitute: the on-screen lab only }
outcomes:
  - Explain why a motor needs a driver and its own battery
  - Wire a motor driver between a micro:bit and a motor
  - Make a motor go forwards, backwards and stop from a program
concepts: [motor driver, separate supply, common ground, IN1 and IN2, forwards and backwards]
safety:
  adult_help: false
  notes:
    - Use only AA batteries in a holder for the motor (at most 6 V). Never use coin or button cells, lithium packs or mains electricity
    - Keep fingers and hair away from a spinning motor or wheel
starter_program: motor-driver
lab: lab-motor-driver
hardware: microbit
evidence:
  code: optional
  circuit: required
  notes: optional
assessment:
  - I can explain why a pin cannot drive a motor directly
  - I can wire a motor driver with its own battery and a shared ground
  - I can make the motor go forwards, backwards and stop from my program
prerequisites: [p2-lab-04, p2-lab-06]
next: null
templates: []
status: in_review
ai_generated: true
reviewed_by: null
build_tested_by: null
---

## Predict

In *A fan with a switch* the motor took a lot more current than an LED. A micro:bit pin gives only about 10 mA.

Open the lab below. A motor is wired straight from P0 to GND. The starter program switches P0 on when you press button A, and off with button B.

Talk with a partner:

- What will happen to the pin when the program switches it on?
- How does the robot in the code editor drive its motors?

## Run

1. Open the starter program in the code editor, then open the lab here and run **Motor driver**.
2. Press button A on the on-screen micro:bit. What does **What's happening** say?

## Investigate

1. A small motor is about 5 Ω. From a 3 V pin with 50 Ω inside, how much current would it try to draw? Is that more than 10 mA?
2. A **motor driver** is a switch the micro:bit controls. Its inputs (IN1, IN2) take almost no current; its outputs (OUT1, OUT2) take power from their **own battery** on VM.
3. The driver's GND, the battery's − and the micro:bit's GND must be joined (a **common ground**), or the inputs have nothing to compare against.

| IN1 | IN2 | Motor |
|---|---|---|
| 1 | 0 | forwards |
| 0 | 1 | backwards |
| 0 | 0 | stops |

## Modify

1. Tap **Stop**. Remove the motor and its two wires.
2. Put a **Motor driver** on the right-hand side of the board. Wire P0 to IN1 and P1 to IN2.
3. Put a **Battery pack** (3 AA, 4.5 V) on the rails. Wire VM to the + rail and the driver's GND to the − rail, and wire the micro:bit's GND to the − rail too.
4. Put the **Motor** on OUT1 and OUT2. Run the program, press A, then B. Watch the **Challenge** box while the motor turns.
5. Change the program so button B makes the motor go **backwards**. How will you stop it now? Add a way.

## Make

Make a **winch** for a cardboard crane: A lifts (forwards) for 2 seconds, B lowers (backwards) for 2 seconds, and it always stops by itself. Hand in your circuit and program. In your notes, draw the path of the motor's current and the path of the micro:bit's signal.

## Try at home

1. Find things at home where something small controls something big: a light switch and a light, a remote and a gate motor.
2. Ask your child: which part decides, and which part does the work?
3. Your child explains how the micro:bit decides and the motor driver does the work from its own battery.

## Teacher notes

- **Timing**: 10 min predict, 10 min run and investigate, 25 min modify, 10 min make.
- **Big idea**: control and power are separate. The microcontroller sends signals; the driver switches the motor's own supply. This is how the Robots For All robot works.
- **Common ground**: learners often forget the micro:bit's GND to the − rail. In the lab the driver then doesn't see the inputs; on a real board it may behave strangely.
- **Real drivers** (L9110S-style boards) lose some voltage inside; a 4.5 V pack gives the motor a little less.
