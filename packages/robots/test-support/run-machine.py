# Runs a program with rfa_robot.py and microbit.py made for a Pico or ESP32 against the machine
# stand-in, and prints the pin trace and results as JSON (NG-g2b4b).
# Usage: MACHINE_SCENARIO='{...}' python3 run-machine.py <module dir> < main.py
import json
import os
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "machine_stub"))
sys.path.insert(0, sys.argv[1])
import machine  # noqa: E402

# MicroPython's time has these; CPython's doesn't.
time.sleep_ms = lambda ms: machine.TRACE.append(["sleep", ms, 0])
time.ticks_ms = lambda: 4321

scope = {"__name__": "__main__", "RESULTS": []}
exec(compile(sys.stdin.read(), "main.py", "exec"), scope)
print(json.dumps({"trace": machine.TRACE, "results": scope["RESULTS"]}))
