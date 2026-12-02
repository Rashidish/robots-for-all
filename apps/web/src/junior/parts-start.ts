// The Junior part cards' taps (robot-parts-next spec §5): the part's ready-made sound, then its
// name and the "find it at home" sentence, one voice at a time (junior-stories S-10).
import { browserClock, browserLog, browserSpeaker, oneVoice } from './one-voice';
import { PART_SOUNDS, type PartSound, soundLength } from './part-sounds';

let audio: AudioContext | null = null;

function play(sound: PartSound): void {
  try {
    audio ??= new AudioContext();
    let t = audio.currentTime;
    for (const [from, to, type, ms] of PART_SOUNDS[sound]) {
      const s = ms / 1000;
      if (from > 0) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = type;
        o.frequency.setValueAtTime(from, t);
        o.frequency.linearRampToValueAtTime(to, t + s);
        g.gain.setValueAtTime(0.12, t);
        g.gain.linearRampToValueAtTime(0.0001, t + s);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + s);
      }
      t += s;
    }
  } catch {
    // No sound on this phone: the name is still spoken.
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function start(): void {
  for (const section of document.querySelectorAll<HTMLElement>('.junior-parts')) {
    const lang = section.dataset['lang'] === 'zu' ? 'zu-ZA' : 'en-ZA';
    const voice = oneVoice(browserSpeaker(lang), browserClock, browserLog);
    window.addEventListener('pagehide', () => voice.clear());
    const buttons = [...section.querySelectorAll<HTMLButtonElement>('button[data-part]')];
    for (const button of buttons) {
      button.addEventListener('click', async () => {
        for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
        const sound = button.dataset['sound'] as PartSound;
        const end = voice.character();
        await voice.ready();
        play(sound);
        await wait(soundLength(sound) + 100);
        end();
        voice.helper(button.getAttribute('aria-label') ?? '', 'part');
      });
    }
  }
}
