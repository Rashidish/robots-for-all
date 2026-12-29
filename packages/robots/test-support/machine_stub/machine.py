# A stand-in for MicroPython's machine module on a Pico or ESP32 (NG-g2b4b): records what
# rfa_robot.py does to each GPIO pin, and reads inputs from MACHINE_SCENARIO.
import json
import os

TRACE = []
_READS = json.loads(os.environ.get("MACHINE_SCENARIO", "{}")).get("reads", {})


class Pin:
    IN = 0
    OUT = 1
    PULL_UP = 2
    PULL_DOWN = 3

    def __init__(self, n, mode=-1, pull=-1):
        self.n = n
        if mode == Pin.IN:
            TRACE.append(["input", n, pull])

    def value(self, v=None):
        if v is None:
            return int(_READS.get(str(self.n), 0))
        TRACE.append(["value", self.n, v])


class PWM:
    def __init__(self, pin):
        self.n = pin.n

    def freq(self, hz):
        TRACE.append(["freq", self.n, hz])

    def duty_u16(self, duty):
        TRACE.append(["duty", self.n, duty])
