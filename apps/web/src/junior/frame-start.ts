// Every Junior screen's frame (junior-tab JT-5, JT-6): the screen says its prompt on arrival (when
// the phone allows sound before a tap) and again on *Say it again*; *For grown-ups* opens only
// after a grown-up holds it for GATE_MS, so a child can't leave the Junior tab by a quick tap. A
// quick tap says "Ask a grown-up" instead. Nothing is stored or sent.
import { GATE_MS } from './tab';
import { juniorVoice } from './voice';

const frame = document.querySelector<HTMLElement>('[data-junior-frame]');
if (frame) {
  const voice = juniorVoice(frame);
  const prompt = frame.dataset['say'] ?? '';
  const ask = frame.dataset['ask'] ?? '';
  // Browsers may refuse sound until the first tap; Say it again is always there.
  voice.say(prompt);
  frame
    .querySelector<HTMLButtonElement>('[data-say-again]')
    ?.addEventListener('click', () => voice.say(prompt));

  const gate = frame.querySelector<HTMLButtonElement>('[data-gate]');
  const grown = frame.querySelector<HTMLElement>('[data-grown]');
  if (gate && grown) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let opened = false;
    const start = () => {
      if (timer !== undefined || !grown.hidden) return;
      opened = false;
      gate.classList.add('holding');
      timer = setTimeout(() => {
        timer = undefined;
        opened = true;
        gate.classList.remove('holding');
        gate.setAttribute('aria-expanded', 'true');
        grown.hidden = false;
        grown.querySelector<HTMLElement>('a, button')?.focus();
      }, GATE_MS);
    };
    const stop = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      gate.classList.remove('holding');
      voice.say(ask);
    };
    gate.addEventListener('pointerdown', (event) => {
      gate.setPointerCapture?.(event.pointerId);
      start();
    });
    for (const end of ['pointerup', 'pointercancel'] as const) gate.addEventListener(end, stop);
    // The keyboard holds too: Enter or Space kept down for the same time.
    gate.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) start();
    });
    gate.addEventListener('keyup', (event) => {
      if (event.key === 'Enter' || event.key === ' ') stop();
    });
    const close = () => {
      grown.hidden = true;
      gate.setAttribute('aria-expanded', 'false');
    };
    // The press that opened the panel must not close it again; a plain tap closes it.
    gate.addEventListener('click', (event) => {
      event.preventDefault();
      if (opened) {
        opened = false;
        return;
      }
      if (!grown.hidden) close();
    });
    frame.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !grown.hidden) {
        close();
        gate.focus();
      }
    });
    gate.addEventListener('contextmenu', (event) => event.preventDefault());
  }
}
