// Voice use case 7 (docs/specs/voice.md, VO-S): the code editor's spoken words, said by the phone's
// own voice (VO-9) until reviewed recordings of them exist. Small on purpose: it loads with the
// editor (PERF-1). A new phrase stops the one before, so a program saying "Too close!" in a loop
// never piles up a queue, and a tap on another block says the new name at once.

export interface SpeechLike {
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
  readonly speaking: boolean;
}

/** The page's language as the phone's voice wants it (en-ZA, zu-ZA…). */
export const voiceLang = (lang: string) => (/^[a-z]{2,3}$/.test(lang) ? `${lang}-ZA` : 'en-ZA');

/** What a block says when tapped: its words, without Blockly's ? for empty sockets. */
export const blockWords = (text: string) =>
  text.replace(/[?]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

export function phoneVoice(
  lang: string,
  engine: () => SpeechLike | undefined = () =>
    'speechSynthesis' in globalThis ? globalThis.speechSynthesis : undefined,
  utterance: (text: string) => SpeechSynthesisUtterance = (text) =>
    new SpeechSynthesisUtterance(text)
) {
  return {
    /** True when this phone has a voice to speak with. */
    get available() {
      return engine() !== undefined;
    },
    /**
     * Says the words now, stopping anything still being said. With `ifQuiet`, words that come
     * while the phone is still talking are skipped instead (a program's phrases in a fast loop).
     */
    say(text: string, ifQuiet = false): boolean {
      const synth = engine();
      const words = text.trim();
      if (!synth || !words) return false;
      if (ifQuiet && synth.speaking) return false;
      synth.cancel();
      const u = utterance(words);
      u.lang = voiceLang(lang);
      synth.speak(u);
      return true;
    },
    stop() {
      engine()?.cancel();
    }
  };
}
