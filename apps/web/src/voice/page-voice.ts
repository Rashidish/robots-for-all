// Voice VO-c (docs/specs/voice.md): what a Junior page (missions, stories, part cards) hands its
// script at build time: the voice module's site switch and the reviewed phrases in its language.
import { featureOn } from '../site';
import type { PageVoice } from './clip-speaker';
import { phrasesFor } from './phrases';

export function pageVoice(lang: string): PageVoice {
  const on = featureOn('voice');
  const phrases = on ? phrasesFor(lang) : null;
  return { on, phrases: phrases ? { ai: phrases.ai, clips: phrases.clips } : null };
}
