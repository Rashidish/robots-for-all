---
id: timing-gate
title: Timing gate
family: senses
grades: [7, 8, 9]
card: "Two micro:bits time a robot's run: the start gate sends a radio message as the robot crosses, the finish gate measures the time and tells the judge's phone."
history: "Electric timing came to the Olympic Games in 1912, in Stockholm, alongside the officials' hand-held stopwatches."
picture_alt: "A race track with a start micro:bit (1) wired to kitchen foil on the start line (2), a finish micro:bit (3) plugged into the judge's phone (4) by USB, and a robot (5) between them."
stand_ins:
  - { item: "a judge with a stopwatch on the judge app", note: "always there if the gate misbehaves" }
  - { item: "two strips of kitchen foil and tape", note: "a contact switch the robot closes as it crosses" }
real_part: "light gates or pressure pads on a race track, joined to a timing computer"
lessons: [p2-timer-01]
learn_first: [microcontroller, radio-bluetooth, switch-fuse]
related: [button, light-sensor]
syllabus_links:
  - subject: Coding and Robotics (CAPS, Senior Phase)
    topic: "Grade 7 robotics, Table 2-8 - radio between two micro:bits; D.7 input, processing and output"
safety:
  adult_help: false
  notes:
    - "Power each micro:bit from its USB cable or a 2 × AA battery pack. Never coin or button cells"
    - "Tape the foil strips flat so nobody trips, and keep them away from mains sockets and plugs"
status: published
ai_generated: true
reviewed_by: Rashid Ishmail
---

## How it works

1. The **start gate** (1) is a micro:bit with two strips of kitchen foil (2) on the start line, one joined to pin 0 and one to GND with crocodile leads. A strip of foil under the robot's front bumper touches both strips as it crosses, closing the switch.
2. The start gate sends a radio message straight away. The **finish gate** (3) notes the time it heard it, using its own clock (`running_time`, in milliseconds).
3. When the robot (5) closes the finish strips, the finish gate works out the run's time, shows it, and prints `time:` and the milliseconds to its USB cable.
4. The finish gate is plugged into the **judge's phone or laptop** (4). In the judge app, under the stopwatch, open **micro:bit timing gate** and tap **Connect the finish gate** (Chrome or Edge). Each time arrives in the run's time box; the judge checks it and saves, or uses the stopwatch instead.
5. The timing program checks the foil about a thousand times a second, so times are good to 1/100 s. The radio message takes about a millisecond.

**Setting up before the event**

1. In the judge app, open **Open the timing program**. It opens in the code editor with two programs: send **micro:bit 1** to the start gate and **micro:bit 2** to the finish gate (Send to micro:bit or Download .hex).
2. Tape the foil strips across the start and finish lines with a 5 mm gap between each pair. Put a strip of foil under each robot's front, or lend teams a foil "shoe".
3. **Calibrate:** with the finish gate connected, press **B** on it: the judge app shows a test time of 1.00 s. Then touch the start strips with foil, count to three and touch the finish strips: about 3 seconds arrives. Press **A** on the finish gate to cancel a run that went wrong.
4. Use your own radio group if another event is next door: change `group=21` in **both** programs.

## Try it

1. Do the lesson **Build a race timer**: build the two gates in blocks, then find out why the block version is only good to about 1/50 s.
2. Time three runs of the same robot with the gate and with a stopwatch. Which times differ more from run to run? Why?
