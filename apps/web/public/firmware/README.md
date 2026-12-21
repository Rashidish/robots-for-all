# MicroPython firmware for the boards

Served from our own domain (zero-rating rule) and downloaded only when a learner taps
**Download .hex** or **Send to micro:bit** (M3 spec §5).

| File | Board | Version | Source | Licence |
|---|---|---|---|---|
| `microbit-v1-micropython-1.1.1.hex` | micro:bit V1 | 1.1.1 | https://github.com/bbcmicrobit/micropython/releases/tag/v1.1.1 | MIT |
| `microbit-v2-micropython-2.1.2.hex` | micro:bit V2 | 2.1.2 | https://github.com/microbit-foundation/micropython-microbit-v2/releases/tag/v2.1.2 | MIT |
| `pico-micropython-1.29.0.uf2` | Raspberry Pi Pico (RP2040) | 1.29.0 | https://micropython.org/download/RPI_PICO/ (`RPI_PICO-20260824-v1.29.0.uf2`) | MIT |
| `esp32-micropython-1.29.0.bin` | ESP32 development board (ESP32_GENERIC) | 1.29.0 | https://micropython.org/download/ESP32_GENERIC/ (`ESP32_GENERIC-20260824-v1.29.0.bin`, written at 0x1000) | MIT |

The micro:bit files are copied unchanged from the micro:bit Python Editor (`microbit-foundation/python-editor-v3`,
`src/micropython/`, MIT). The version is part of each file name, so devices that saved an older copy offline fetch the new one.
To update: copy the newer files from there with the new version in the name, update
`apps/web/src/code/hex.ts` and this table.

The Pico and ESP32 files (EL-j2d) are copied unchanged from micropython.org and downloaded only when someone
sets up a board (*First time? Put MicroPython on the …*). Their SHA-256 is in each controller profile
(`content/controllers/<id>.json`, `flash.firmware`) and is checked before anything is written to a board;
a test checks the files match. To update: copy the newer file with its version in the name, then update
the profile and this table.
