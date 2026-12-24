// Voice VO-P1 (docs/specs/voice.md VO-2, VO-13, VO-14; ADR-0031): the voice engines voice-make may
// run on our own machine. An engine is listed here only when its code **and** its model weights
// allow commercial use, each with its licence and a link. Anything else is refused by name, with
// the reason, so no file that ships comes from it.
//
// The voice register in the back office (migration 0249, 0430) is still where each voice is made
// usable: the engine passing here is necessary, not enough.
import { join } from 'node:path';

export interface Licence {
  name: string;
  url: string;
}

export interface Engine {
  id: string;
  /** What it is, in a line (shown by `--engine help`). */
  about: string;
  code: Licence;
  weights: Licence;
  /** Language codes it speaks well enough to try (the pilot decides if it is good enough). */
  languages: readonly string[];
  /** True when it can speak in a person's voice from a short sample (VO-14: consent first). */
  clones: boolean;
  /** The helper beside this file that speaks for voice-make (same JSON in and out as Kokoro's). */
  helper: string;
}

export const ENGINES: readonly Engine[] = [
  {
    id: 'kokoro',
    about: 'Kokoro 82M, our English voice (VO-3); built-in voices, no cloning',
    code: { name: 'Apache 2.0', url: 'https://github.com/hexgrad/kokoro/blob/main/LICENSE' },
    weights: { name: 'Apache 2.0', url: 'https://huggingface.co/hexgrad/Kokoro-82M' },
    languages: ['en'],
    clones: false,
    helper: 'kokoro_say.py'
  },
  {
    id: 'chatterbox',
    about:
      "Chatterbox (Resemble AI): English, a consented adult's voice from a sample (VO-14); every file carries Resemble's inaudible Perth watermark",
    code: { name: 'MIT', url: 'https://github.com/resemble-ai/chatterbox/blob/master/LICENSE' },
    weights: { name: 'MIT', url: 'https://huggingface.co/ResembleAI/chatterbox' },
    languages: ['en'],
    clones: true,
    helper: 'chatterbox_say.py'
  }
];

/**
 * Engines and apps that may not make files that ship, and why (VO-2, VO-13). Kept by name so a
 * mistyped or hopeful `--engine` gets the reason, not a missing-file error.
 */
export const REFUSED: Readonly<Record<string, string>> = {
  voicestudio:
    'VoiceStudio is an app (AGPL-3.0): try voices with it on your own machine, but make files that ship only with a listed engine (VO-13)',
  piper: 'not Piper until its model and voice licences allow commercial use (VO-2)',
  xtts: "XTTS's weights are under the Coqui Public Model Licence, non-commercial only (VO-2)",
  'f5-tts': "F5-TTS's weights are CC BY-NC, non-commercial only (VO-2)",
  mms: "Meta's MMS voices are CC BY-NC, non-commercial only (VO-13)"
};

/** The engine for a name and language, or an error that says what to do. */
export function engineFor(name: string, lang: string): Engine {
  const id = name.trim().toLowerCase();
  const refused = REFUSED[id] ?? REFUSED[id.replace(/_/g, '-')];
  if (refused) throw new Error(`--engine ${id} is not allowed: ${refused}`);
  const engine = ENGINES.find((e) => e.id === id);
  if (!engine) {
    throw new Error(`--engine must be one of ${ENGINES.map((e) => e.id).join(', ')} (ADR-0031)`);
  }
  if (!engine.languages.includes(lang)) {
    throw new Error(
      `${engine.id} doesn't speak ${lang}; no listed engine does yet (ADR-0031): that language waits for human recordings or the home-language provider (VO-16)`
    );
  }
  return engine;
}

/**
 * The command voice-make runs for an engine. A cloning engine needs `sample`: a WAV of an adult
 * whose written consent is in the voice register (VO-14); a built-in voice engine refuses one.
 */
export function engineCommand(engine: Engine, dir: string, sample?: string): string[] {
  if (sample && !engine.clones) throw new Error(`${engine.id} doesn't take a --sample`);
  const cmd = ['python3', join(dir, engine.helper)];
  return sample ? [...cmd, '--sample', sample] : cmd;
}

/** Engines that speak a language (for the pilot, VO-16). */
export const enginesFor = (lang: string): Engine[] =>
  ENGINES.filter((e) => e.languages.includes(lang));
