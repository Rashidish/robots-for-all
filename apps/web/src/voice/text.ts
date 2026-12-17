// Voice VO-5 (docs/specs/voice.md): the text as a voice reads it, the same letters however the
// lines and spaces fall. Shared by the build (hashes, phrase lists) and the phone (finding a
// phrase's recording), so it uses nothing but the language itself.
export function voiceText(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim();
}
