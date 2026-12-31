# Servos, motors and sensors for the parts catalogue

> **Version:** 1.0 · **Date:** 2026-12-31 · **Owner:** Rashid Ishmail · **From:** the planning chat
> **Why:** owner, 2026-12-31: "Builders may use many types, so find as many as you can." For Workbench (`docs/specs/workbench.md` §9.1) and every lesson that names parts. Claude Code adds them to `content/parts/catalogue.json` (queue item CAT-a), each entry `ai_generated` and reviewed before it shows.
> **Prices:** rand ranges incl. VAT. "Checked" means a South African shop's own page showed that price on 2026-12-31 (store in brackets); "estimate" means no South African page was found and the range needs checking in two shops, as for the existing entries. Prices change: every entry keeps its `checked` date.

## 1. Rules for every part

1. **The micro:bit works on 3 V.** A sensor must be powered from the micro:bit's 3V pin, or its signal must be 3 V safe. Parts that need 5 V and send a 5 V signal back are marked **not with micro:bit** and kept only for Pico or ESP32 builds, or left out.
2. **Batteries only, low voltage** (CLAUDE.md §8): servos and motors run from the 3 × AA pack (4.5 V) through a driver or their own power wire, never from the micro:bit's 3V pin.
3. **Use what the micro:bit already has first.** It has an accelerometer, a compass, a light sensor, a temperature sensor, a microphone and a touch logo (V2). A class kit should not buy a separate part for these; the separate parts below are for builders who want more range or precision.
4. **Left out on purpose:** gas sensors (MQ series: hot heaters, 5 V, high current), flame sensors (they invite play with fire), mains relays used on mains, and anything over 6 V.

## 2. Servos and motors

| Proposed id | What it is | Good for | Power | micro:bit | Rand | Tier |
|---|---|---|---|---|---|---|
| `micro-servo` (exists) | SG90 positional servo, 180°, plastic gears | Look left and right, gates, arms, nodding heads | 4.8–6 V from the battery pack; signal 3 V works | Yes | R35–75 (checked: PiShop R36.90; Kitronik SG90 at RS R111.65) | **Class kit** |
| `micro-servo-continuous` | SG90 360° continuous rotation servo | Wheels on small robots (no driver needed), winches | 4.8–6 V | Yes | R25–140 (checked: PiShop R24.90; FS90R at Bob Shop R136.76) | Optional |
| `micro-servo-metal` | MG90S, metal gears, 180° | Arms and grippers that get knocked | 4.8–6 V | Yes | R60–110 (estimate) | Optional |
| `standard-servo` | MG996R standard servo, about 5× the torque | Large arms only | 4.8–6 V, stall about 1.4 A: needs its own battery pack | Signal yes, power no | R90–180 (estimate) | **Advanced, not for class kits** |
| `servo-bracket-pan-tilt` | Pan and tilt bracket for two micro servos | A sensor head that looks around | none | Yes | R40–80 (estimate) | Optional |
| `servo-extension` | Servo extension lead, 20–30 cm | Reaching the board | none | Yes | R5–15 (estimate) | Optional |
| `stepper-small` | 28BYJ-48 5 V stepper with ULN2003 driver board | Exact turns: dials, clocks, turntables | 4.5–5 V pack through the driver | Yes (4 signal pins) | R60–90 for motor and driver (checked: motor R30 at RSE Electronics via PriceCheck; set about R76 at PiShop via Bob Shop) | Optional |
| `gear-motor-encoder` | N20 gear motor with encoder | Measuring how far wheels turned | 3–6 V through a driver | Yes | R120–200 (estimate) | Advanced |
| `hobby-motor`, `gear-motor`, `motor-driver` (exist) | | | | | | |

## 3. Distance and obstacles

| Proposed id | What it is | Good for | Power | micro:bit | Rand | Tier |
|---|---|---|---|---|---|---|
| `ultrasonic-3v` | RCWL-1601 ultrasonic distance sensor, 2–450 cm, HC-SR04 compatible, runs on 3–5.5 V | **Obstacle rover, look left and right** | micro:bit 3V | **Yes** | R30–60 (checked: Micro Robotics R32.20) | **Class kit** |
| `ultrasonic-5v` | HC-SR04 ultrasonic, 5 V only | Pico and ESP32 builds with 5 V | 5 V | **Not with micro:bit** (5 V echo can damage it) | R25–45 (estimate) | Avoid for micro:bit |
| `ultrasonic-waterproof` | RCWL-1670 waterproof ultrasonic | Outdoor builds, water-level projects | 3–5 V | Yes | R140–170 (checked: Micro Robotics R158.70) | Advanced |
| `tof-distance` | VL53L0X laser time-of-flight, about 3–120 cm, I2C | Precise short distances, small robots | 3 V | Yes (I2C) | R180–280 (checked: PiShop R234.24; Bob Shop R271.72; M5Stack unit at RS R178.66) | Advanced |
| `ir-proximity-sensor` (exists) | IR obstacle module | Near obstacles, edge of table | 3–5 V | Yes | | |
| `bump-switch` | Micro switch with lever (limit switch) | Bumpers that stop the robot on contact | none (a switch) | Yes | R5–15 (estimate) | **Class kit** |

## 4. Lines, colour and light

| Proposed id | What it is | Good for | Power | micro:bit | Rand | Tier |
|---|---|---|---|---|---|---|
| `line-sensor` (exists) | Line sensor module | Line followers | | | | |
| `line-sensor-single` | TCRT5000 single IR reflective module | One-sensor line followers, counting stripes | 3.3–5 V | Yes | R15–40 (checked: PiShop R14.89) | Class kit |
| `line-sensor-3` | 3-channel line tracking board | Smoother line following | 3.3–5 V | Yes | R60–150 (estimate) | Optional |
| `colour-sensor` | TCS34725 RGB colour sensor, I2C | Sorting by colour, colour-coded tracks | 3.3 V | Yes (I2C) | R100–280 (checked: Waveshare module R279 at Bob Shop; generic boards cheaper, estimate) | Advanced |
| `light-sensor-ldr` | Light-dependent resistor with resistor | Light seekers (the micro:bit's own light sensor first) | 3 V | Yes | R2–10 (estimate) | Optional |
| `light-sensor-lux` | BH1750 light meter, I2C | Measuring light in lux | 3 V | Yes (I2C) | R40–70 (estimate) | Advanced |

## 5. Touch, motion and position

| Proposed id | What it is | Good for | Power | micro:bit | Rand | Tier |
|---|---|---|---|---|---|---|
| `touch-sensor` | TTP223 capacitive touch pad | Touch buttons on cardboard | 3–5 V | Yes | R15–40 (checked: Bob Shop R39.67) | Optional |
| `pir-sensor` (exists, HC-SR501) | PIR motion sensor | Alarms, rhino patrol cameras | **needs 5–20 V supply** | Use `pir-mini` instead on micro:bit builds | (exists: R35–80; checked R26–47) | Fix the entry's voltage |
| `pir-mini` | AM312 mini PIR, 2.7–12 V | Motion alarms on a micro:bit | 3 V | Yes | R30–60 (estimate) | Class kit |
| `tilt-switch` | Ball tilt switch module | Tip-over alarms (the micro:bit's accelerometer first) | 3–5 V | Yes | R10–20 (estimate) | Optional |
| `imu-6axis` | MPU-6050 gyro and accelerometer, I2C | Balancing robots, steady turns | 3.3 V | Yes (I2C) | R50–95 (checked: Bob Shop R86.39) | Advanced |
| `hall-sensor` | A3144 hall effect switch module | Counting wheel turns with a magnet, door sensors | 3–5 V | Yes | R10–30 (estimate) | Optional |
| `reed-switch` | Reed switch module | Magnet switches, gates | none | Yes | R10–25 (estimate) | Optional |
| `rotary-encoder` | KY-040 rotary knob | Dials and menus on controllers | 3–5 V | Yes | R20–40 (estimate) | Optional |
| `joystick` | Two-axis joystick module | Hand controllers (radio to the robot) | 3 V | Yes (two analogue pins) | R25–45 (estimate) | Optional |
| `ir-receiver-kit` | IR receiver with a small remote | TV-remote-controlled robots | 3–5 V | Yes | R30–60 (estimate) | Optional |

## 6. Environment (for science projects)

| Proposed id | What it is | Good for | Power | micro:bit | Rand | Tier |
|---|---|---|---|---|---|---|
| `temp-humidity-sensor`, `moisture-sensor` (exist) | | | | | | |
| `temp-waterproof` | DS18B20 waterproof temperature probe | Water and soil temperature | 3 V | Yes | R40–90 (estimate) | Optional |
| `sound-sensor` | Sound module with microphone | Loudness (the micro:bit V2's own microphone first) | 3–5 V | Yes | R15–35 (estimate) | Optional |

## 7. What to add first (for Workbench's first builds)

1. `ultrasonic-3v` (RCWL-1601): the obstacle rover's sensor, R30–60.
2. `micro-servo` (exists) with `servo-bracket-pan-tilt`: look left and right.
3. `bump-switch`: the cheapest obstacle sensor, R5–15.
4. `line-sensor-single`: one-sensor line following, R15–40.
5. `pir-mini`: fixes the 5 V problem with the existing PIR entry.

Everything else is added to the catalogue as **optional** or **advanced**, so builders who own other parts find them, while class kits stay cheap.

## 8. For Claude Code (CAT-a)

- Add each new id to `content/parts/catalogue.json` with `zar`, `per` (`group` for sensors and servos), `kind: electronics`, `voltage`, `checked: 2026-12-31`, `source` ("Checked at <store>, 2026-12-31" or "AI estimate: check in two shops"), `buy` links to the stores already in `stores.json` (Communica, Micro Robotics, DIYElectronics, PiShop), and a new field `tier` (`class` | `optional` | `advanced` | `avoid`) plus `microbit` (`yes` | `i2c` | `no`) if the schema allows; otherwise list both as a schema change in the PR.
- Correct `pir-sensor`'s voltage (the HC-SR501 needs a 5–20 V supply) and point micro:bit lessons to `pir-mini`.
- Don't add the parts in §1.4. Don't add `ultrasonic-5v` to any micro:bit lesson.
- Every entry is AI-sourced: it shows only once reviewed in the back office, like the existing entries.

## Sources (checked 2026-12-31)

- Micro Robotics: [RCWL-1601](https://www.robotics.org.za/RCWL-1601); [ultrasonic range sensors](https://robotics.org.za/index.php?path=57_1340&route=product%2Fcategory) (RCWL-1670).
- PiShop: [SG90 servo](https://www.pishop.co.za/store/sg90-universal-9g-servo-motors-w-accessories-for-rc-robot--helicopter---blue---yellow); [SG90 continuous](https://www.pishop.co.za/store/sg90-micro-360-degree-continuous-rotation-servo); [VL53L0X](https://pishop.co.za/store/vl53l0x-v2-laser-tof-distance-sensor-module); [TCRT5000](https://www.pishop.co.za/store/tcrt5000-infrared-reflective-sensor-module).
- RS South Africa: [Kitronik SG90](https://za.rs-online.com/web/p/stem-motion-components/2153180); [M5Stack ToF unit](https://za.rs-online.com/web/p/sensor-development-tools/2027609).
- Bob Shop: [FS90R continuous servo](https://www.bobshop.co.za/micro-360-degree-continuous-rotation-servo/p/652961259); [VL53L0X](https://www.bobshop.co.za/vl53l0x-v2-laser-tof-distance-sensor-module/p/626813743); [TCS34725](https://www.bobshop.co.za/waveshare-tcs34725-color-sensor-module-high-sensitivity-i2c-interface/p/631331821); [TTP223 touch](https://www.bobshop.co.za/touch-sensor-arduino-compatible/p/640040096); [MPU-6050](https://www.bobshop.co.za/6dof-mpu-6050-3-axis-gyro-with-accelerometer-sensor-controller-module/p/658764209); [HC-SR501 listings](https://www.bobshop.co.za/sensor-motion-pir-module-hc-sr501-local-stock/p/644411357) (5–20 V supply); [stepper with ULN2003](https://www.bobshop.co.za/stepper-motor-with-uln2003-driver-dc-5v/p/613701816).
- PriceCheck: [28BYJ-48 stepper](https://www.pricecheck.co.za/offers/249865347/5V+Stepper+Motor+28BYJ-48).
- Specifications: [RCWL-1601 at The Pi Hut](https://thepihut.com/products/ultrasonic-distance-sensor-3v-or-5v-hc-sr04-compatible) (3–5.5 V); [servo comparison](https://polarparts.ca/guides/choosing-a-servo-for-robotics) (MG996R stall 1.4 A).
