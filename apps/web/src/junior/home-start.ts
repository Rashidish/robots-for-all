// The Junior home's tiles (junior-tab JT-4): tap once to hear the tile's name, tap again (or
// hold) to open it. Names come from a reviewed recording of exactly those words when there is
// one, else the phone's voice (Voice VO-8, VO-9). With voice off, or a phone that can say nothing,
// a tile opens on the first tap. Nothing is sent anywhere.
import { browserSpeaker } from './one-voice';
import { ARMED_MS, LONG_PRESS_MS, tapAction } from './tab';
import { clipFor, hasSpeech } from '../guides/read-aloud';
import { clipSpeaker, type PageVoice } from '../voice/clip-speaker';
import { voiceOffForMe } from '../voice/module';
import { canPlayOpus } from '../voice/opus';

const home = document.querySelector<HTMLElement>('[data-junior-home]');
if (home) {
  const lang = home.dataset['lang'] ?? 'en';
  let voice: PageVoice | null = null;
  try {
    voice = JSON.parse(home.dataset['voice'] ?? 'null') as PageVoice | null;
  } catch {
    voice = null;
  }
  let offForMe = false;
  if (voice?.on) {
    try {
      voiceOffForMe(window.localStorage, window.sessionStorage, fetch, (off) => {
        offForMe = off;
      });
    } catch {
      // Storage blocked: nothing kept about the person, so the voice stays.
    }
  }
  const speech = hasSpeech();
  const speaker = clipSpeaker(browserSpeaker(lang), voice?.phrases ?? null, canPlayOpus());
  const canSay = (words: string) =>
    !!voice?.on && !offForMe && (speech || clipFor(voice, words) !== undefined);

  let armed: string | null = null;
  let disarm: ReturnType<typeof setTimeout> | undefined;
  let press: ReturnType<typeof setTimeout> | undefined;

  for (const tile of home.querySelectorAll<HTMLAnchorElement>('a[data-tile]')) {
    const id = tile.dataset['tile'] ?? '';
    const words = tile.dataset['say'] ?? tile.textContent?.trim() ?? '';
    tile.addEventListener('click', (event) => {
      // A click with no pointer behind it (Enter, a screen reader) has detail 0.
      const action = tapAction(armed, id, event.detail === 0, canSay(words));
      if (action === 'open') return;
      event.preventDefault();
      for (const other of home.querySelectorAll('a[data-tile]')) other.classList.remove('armed');
      tile.classList.add('armed');
      armed = id;
      clearTimeout(disarm);
      disarm = setTimeout(() => {
        armed = null;
        tile.classList.remove('armed');
      }, ARMED_MS);
      speaker.speak(words, () => undefined);
    });
    // Holding a tile opens it straight away.
    tile.addEventListener('pointerdown', () => {
      clearTimeout(press);
      press = setTimeout(() => {
        speaker.cancel();
        window.location.assign(tile.href);
      }, LONG_PRESS_MS);
    });
    for (const end of ['pointerup', 'pointerleave', 'pointercancel'] as const)
      tile.addEventListener(end, () => clearTimeout(press));
    // A long press must not open the phone's link menu instead.
    tile.addEventListener('contextmenu', (event) => event.preventDefault());
  }
}
