# ADR-0031: Voice engines for voice-make

- **Status:** Proposed (the owner accepts it and records each engine's voices in the voice register)
- **Date:** 2026-12-24
- **Decider:** Rashid Ishmail (owner); drafted by Claude Code (VO-P1)

## Context
Read to me files are made once, on our own machine, by `npm run voice-make` (VO-3), and served from
our domain. Until now it ran Kokoro for English, and `--engine` took any command. The owner's
decisions of 2026-12-24 (voice spec §3a) ask for more natural voices, without the VoiceStudio app:

- **VO-13:** only engines whose code **and** model weights allow commercial use; each recorded with
  an ADR and in the voice register. VoiceStudio (AGPL-3.0) may be used on our own machine to try
  voices, never to make files that ship unless its engine passes this rule.
- **VO-14:** cloned voices: the owner's voice for English, consenting native-speaker adults for home
  languages, written consent kept, withdrawable; never a child, never a public figure.
- **VO-16:** a pilot of five safety notes and one Cyber page in English, isiZulu, Sesotho and
  Afrikaans with the best engine that passes VO-13.

## Options considered
| Engine | Code | Weights | Languages | Cloning | Result |
|---|---|---|---|---|---|
| Kokoro 82M | Apache 2.0 | Apache 2.0 | English (and others we don't need) | No | **Kept** (already in use) |
| Chatterbox (Resemble AI) | MIT | MIT | English; the multilingual model's 23 languages don't include isiZulu, Sesotho or Afrikaans | Yes, from a short sample | **Added** for English and the owner's cloned voice |
| XTTS v2 (Coqui) | MPL 2.0 | Coqui Public Model Licence, non-commercial | Many | Yes | Refused (VO-2) |
| F5-TTS | MIT | CC BY-NC | Few | Yes | Refused (VO-2) |
| Meta MMS-TTS | CC BY-NC | CC BY-NC | isiZulu, Sesotho, Afrikaans and many more | No | Refused: non-commercial weights |
| Piper | — | Each voice's own licence | Some | No | Refused until its model and voice licences allow commercial use (VO-2) |
| VoiceStudio | AGPL-3.0 app | Depends on the engine inside | — | — | Only to try voices on our own machine (VO-13) |

No open engine we found has weights for **isiZulu, Sesotho or Afrikaans** under a licence that allows
commercial use. Open, commercially licensed **recordings** exist for South African languages (for
example Google's OpenSLR 32 set, CC BY-SA 4.0, and the NCHLT corpora), so a voice could be trained
on them; that is a project of its own, not part of this decision.

## Decision
1. `scripts/voice-make/engines.ts` lists the engines voice-make may run, each with its code and
   weights licence and a link, the languages it may try and whether it clones. `--engine` takes a
   name from that list (default `kokoro`); a raw command is no longer accepted. `--engine help`
   prints the list.
2. Refused engines are named, with the reason, so `--engine voicestudio` (or `xtts`, `f5-tts`,
   `mms`, `piper`) stops with why. The voice register refuses the same providers as usable
   (migration 0430 adds VoiceStudio and MMS to Piper, XTTS and F5-TTS).
3. **Chatterbox** is added (`chatterbox_say.py`), English only. `--sample <wav>` speaks in a
   person's voice; only for a voice in the register with that adult's written consent (VO-14).
   Chatterbox gives no word timings, so the helper estimates each word's start from its letters;
   the reviewer hears every page before it is published (VO-5). Every Chatterbox file carries
   Resemble AI's inaudible Perth watermark, which marks it as AI-made; that fits VO-8.
4. Asking for a language no listed engine speaks stops with: *that language waits for human
   recordings or the home-language provider (VO-16)*.
5. Adding an engine later is a new row in `engines.ts`, its helper beside it, this ADR's table
   updated and its voices recorded in the register by the owner.

## Consequences
- The pilot (VO-16) can make English files now, with Kokoro or the owner's cloned voice once he
  records his sample. isiZulu, Sesotho and Afrikaans have no engine that passes VO-13 today, so in
  the pilot they wait for native-speaker recordings (VO-15) or the home-language provider (§2),
  unless the owner chooses to train a voice on openly licensed recordings.
- Nothing runs in the browser or in CI: engines run on our own machine only, as Kokoro does.
- The licence facts above were read from each project's published licence pages on 2026-12-24; the
  owner checks them again when recording each voice in the register (VO-2).
