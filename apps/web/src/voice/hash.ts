// Voice VO-5 (docs/specs/voice.md): a recording is tied to a hash of the text it reads. When the
// text is edited the hash no longer matches, the recording is left out of the page, and the
// player reads the text with the phone's voice until a new recording is reviewed. Build time only
// (the hash is worked out when the page is made, never on the phone).
import { createHash } from 'node:crypto';

/** The text as a voice reads it: the same letters, however the lines and spaces fall. */
export function voiceText(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** The hash a recording carries in `text_hash`: SHA-256 of the normalised text, in hex. */
export function voiceTextHash(text: string): string {
  return createHash('sha256').update(voiceText(text), 'utf8').digest('hex');
}
