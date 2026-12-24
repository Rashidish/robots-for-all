#!/usr/bin/env python3
# Voice VO-P1 (docs/specs/voice.md VO-13, VO-14; ADR-0031): the Chatterbox voice for voice-make.ts,
# run on our own machine only. Reads {"text", "voice", "lang", "wav"} as JSON on stdin, writes the
# spoken text to "wav" (mono) and prints {"words": [{"text", "start"}]}.
#
#   --sample <file.wav>  speak in that adult's voice. Only a voice in the voice register with their
#                        written consent recorded (VO-14); never a child, never a public figure.
#                        Without it, Chatterbox's own voice speaks.
#
# One-time set-up on the machine that makes files (code and weights MIT; the model downloads once):
#   python3 -m pip install "chatterbox-tts>=0.1.4" soundfile
# Chatterbox gives no word timings, so each word's start is estimated from its letters across the
# audio; a reviewer hears the whole file before it is published (VO-5).
import argparse
import json
import re
import sys
import wave

import numpy as np


def estimate(text: str, seconds: float) -> list:
    words = text.split()
    weights = [max(1, len(re.sub(r"\W", "", w))) + 1 for w in words]
    total = float(sum(weights)) or 1.0
    out, at = [], 0.0
    for word, weight in zip(words, weights):
        out.append({"text": word, "start": round(at * seconds / total, 3)})
        at += weight
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample")
    args = parser.parse_args()
    job = json.load(sys.stdin)
    if job.get("lang") != "en":
        raise SystemExit("chatterbox speaks English only here (ADR-0031)")

    from chatterbox.tts import ChatterboxTTS

    device = "cpu"
    try:
        import torch

        if torch.cuda.is_available():
            device = "cuda"
    except ImportError:
        pass
    model = ChatterboxTTS.from_pretrained(device=device)
    if args.sample:
        audio = model.generate(job["text"], audio_prompt_path=args.sample)
    else:
        audio = model.generate(job["text"])
    data = audio.squeeze().cpu().numpy() if hasattr(audio, "cpu") else np.asarray(audio).squeeze()
    rate = int(model.sr)
    pcm = (np.clip(data, -1, 1) * 32767).astype("<i2")
    with wave.open(job["wav"], "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(pcm.tobytes())
    json.dump({"words": estimate(job["text"], len(data) / rate)}, sys.stdout)


if __name__ == "__main__":
    main()
