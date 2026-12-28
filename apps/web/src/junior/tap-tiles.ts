// Junior's picture tiles (junior-tab JT-4, JT-13): tap once to hear the tile's name, tap again (or
// hold) to open it. Names come from a reviewed recording of exactly those words when there is
// one, else the phone's voice (Voice VO-8, VO-9). With voice off, or a phone that can say nothing,
// a tile opens on the first tap; Enter and screen readers open at once. Nothing is sent anywhere.
import { ARMED_MS, LONG_PRESS_MS, tapAction } from './tab';
import { juniorVoice } from './voice';

/** Makes every `a[data-tile]` inside `root` speak first and open second. */
export function tapTiles(root: HTMLElement): void {
  const voice = juniorVoice(root);
  const tiles = [...root.querySelectorAll<HTMLAnchorElement>('a[data-tile]')];

  let armed: string | null = null;
  let disarm: ReturnType<typeof setTimeout> | undefined;
  let press: ReturnType<typeof setTimeout> | undefined;

  for (const tile of tiles) {
    const id = tile.dataset['tile'] ?? '';
    const words = tile.dataset['say'] ?? tile.textContent?.trim() ?? '';
    tile.addEventListener('click', (event) => {
      // A click with no pointer behind it (Enter, a screen reader) has detail 0.
      const action = tapAction(armed, id, event.detail === 0, voice.canSay(words));
      if (action === 'open') return;
      event.preventDefault();
      for (const other of tiles) other.classList.remove('armed');
      tile.classList.add('armed');
      armed = id;
      clearTimeout(disarm);
      disarm = setTimeout(() => {
        armed = null;
        tile.classList.remove('armed');
      }, ARMED_MS);
      voice.say(words);
    });
    // Holding a tile opens it straight away.
    tile.addEventListener('pointerdown', () => {
      clearTimeout(press);
      press = setTimeout(() => {
        voice.cancel();
        window.location.assign(tile.href);
      }, LONG_PRESS_MS);
    });
    for (const end of ['pointerup', 'pointerleave', 'pointercancel'] as const)
      tile.addEventListener(end, () => clearTimeout(press));
    // A long press must not open the phone's link menu instead.
    tile.addEventListener('contextmenu', (event) => event.preventDefault());
  }
}
