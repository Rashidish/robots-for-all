// Event builder EV-81 (EV-ME-b): the reminder banner on any page (EventReminders.astro). Loaded by
// BaseLayout only when this phone noted that a learner has an event on, so other pages download
// and ask nothing. Asks every 30 seconds while the page is shown and the learner is signed in.
import { browserStore, currentLearner } from '../learner/sessions';
import { noteEventsOn } from './events-on';
import {
  askReminders,
  chime,
  myEventHref,
  newestPerEvent,
  REMINDER_POLL_SECONDS,
  REMINDER_SOUND_STORE,
  type Reminder,
  reminderKey,
  soundOn
} from './reminders';

const local = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function startReminders(box: HTMLElement): void {
  const text = box.querySelector<HTMLElement>('[data-reminder-text]');
  const link = box.querySelector<HTMLAnchorElement>('[data-reminder-link]');
  const close = box.querySelector<HTMLButtonElement>('[data-reminder-close]');
  const sound = box.querySelector<HTMLButtonElement>('[data-reminder-sound]');
  if (!text || !link || !close || !sound) return;
  // The words come from the page (data-on-deck, data-next, data-sound-off, data-sound-on).
  const words: Record<string, string | undefined> = {
    learner_reminder_on_deck: box.dataset['onDeck'],
    learner_reminder_next: box.dataset['next'],
    learner_reminder_sound_off: box.dataset['soundOff'],
    learner_reminder_sound_on: box.dataset['soundOn']
  };
  const label = (key: string) => words[key] ?? '';
  const queue: Reminder[] = [];

  const showSound = () => {
    const on = soundOn(local());
    sound.textContent = label(on ? 'learner_reminder_sound_off' : 'learner_reminder_sound_on');
  };
  const show = () => {
    const r = queue.shift();
    if (!r) {
      box.hidden = true;
      return;
    }
    text.textContent = label(reminderKey(r.kind))
      .replaceAll('{event}', r.name)
      .replaceAll('{table}', String(r.arena))
      .replaceAll('{run}', String(r.run));
    link.href = myEventHref(r.event);
    showSound();
    box.hidden = false;
    chime(soundOn(local()));
  };
  close.addEventListener('click', show);
  sound.addEventListener('click', () => {
    try {
      localStorage.setItem(REMINDER_SOUND_STORE, soundOn(local()) ? 'off' : 'on');
    } catch {
      // Storage blocked: the sound stays as it was.
    }
    showSound();
  });

  const ask = async () => {
    if (document.visibilityState !== 'visible') return;
    let who: string | null = null;
    try {
      who = currentLearner(sessionStorage, Date.now());
    } catch {
      who = null;
    }
    if (!who) return;
    const s = (await browserStore().all()).find((x) => x.learnerId === who);
    if (!s || s.expiresAt * 1000 <= Date.now()) return;
    const got = await askReminders(s.token, fetch);
    if (!got) return;
    noteEventsOn(local(), who, got.on);
    if (got.new.length === 0) return;
    const wasEmpty = box.hidden;
    queue.push(...newestPerEvent(got.new));
    if (wasEmpty) show();
  };
  void ask();
  setInterval(() => void ask(), REMINDER_POLL_SECONDS * 1000);
  document.addEventListener('visibilitychange', () => void ask());
}
