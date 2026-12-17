#!/usr/bin/env python3
# Voice VO-a2a (docs/specs/voice.md VO-3): the Kokoro voice for voice-make.ts, run on our own
# machine only. Reads {"text", "voice", "lang", "wav"} as JSON on stdin, writes the spoken text to
# "wav" (24 kHz mono) and prints {"words": [{"text", "start"}]} with each word's start in seconds.
#
# One-time set-up on the machine that makes files (Kokoro is Apache-2.0; the model downloads once):
#   python3 -m pip install "kokoro>=0.9" soundfile
# The voice's first letter picks its accent: a = American English, b = British English.
import json
import sys
import wave

import numpy as np
from kokoro import KPipeline

RATE = 24000


def main() -> None:
    job = json.load(sys.stdin)
    voice = job["voice"]
    pipeline = KPipeline(lang_code=voice[0])
    chunks = []
    words = []
    offset = 0.0
    for result in pipeline(job["text"], voice=voice):
        audio = result.audio
        if audio is None:
            continue
        samples = audio.numpy() if hasattr(audio, "numpy") else np.asarray(audio)
        for token in result.tokens or []:
            if token.start_ts is not None:
                words.append({"text": token.text, "start": round(offset + token.start_ts, 3)})
        chunks.append(samples)
        offset += len(samples) / RATE
    data = np.concatenate(chunks) if chunks else np.zeros(RATE // 2, dtype=np.float32)
    pcm = (np.clip(data, -1, 1) * 32767).astype("<i2")
    with wave.open(job["wav"], "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(pcm.tobytes())
    json.dump({"words": words}, sys.stdout)


if __name__ == "__main__":
    main()
