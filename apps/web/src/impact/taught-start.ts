// Starts "I taught this" on a lesson page. Signed out: an anonymous call to /db/ with no session.
// Signed in (an adult session on this device): the account client, loaded only then. Offline or on
// a network failure, the count waits on this device and is sent when the phone is online.
import {
  numberOrNull,
  readTaught,
  type Taught,
  taughtArgs,
  taughtProblems,
  writeTaught
} from './taught';
import { today } from './prints';

const store = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
const has = (k: string) => {
  try {
    return Boolean(store?.getItem(k));
  } catch {
    return false;
  }
};

/** retry: offline or the server is away (kept on the phone); bad: refused, so not kept. */
type Outcome = 'ok' | 'staff' | 'retry' | 'bad';

const outcome = (status: number): Outcome =>
  status === 401 || status === 403 ? 'staff' : status >= 400 && status < 500 ? 'bad' : 'retry';

async function send(t: Taught): Promise<Outcome> {
  try {
    if (t.signedIn) {
      const { browserClient } = await import('../account/client');
      await browserClient().rpc('record_taught', taughtArgs(t));
      return 'ok';
    }
    const r = await fetch('/db/rest/v1/rpc/record_taught', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify(taughtArgs(t))
    });
    return r.ok ? 'ok' : outcome(r.status);
  } catch (err) {
    return outcome((err as { status?: number }).status ?? 0);
  }
}

async function sendWaiting() {
  const waiting = readTaught(store);
  if (waiting.length === 0 || !navigator.onLine) return;
  const left: Taught[] = [];
  for (const t of waiting) if ((await send(t)) === 'retry') left.push(t);
  writeTaught(store, left);
}

const box = document.querySelector<HTMLDetailsElement>('details[data-taught]');
// A learner signed in on this phone doesn't see it (it is for teachers and coaches).
const learnerHere = (() => {
  try {
    return Boolean(window.sessionStorage.getItem('rfa-learner-now'));
  } catch {
    return false;
  }
})();
if (box && !learnerHere) {
  const words = JSON.parse(box.dataset['words'] ?? '{}') as Record<string, string>;
  const signedIn = has('rfa-session');
  box.hidden = false;
  const form = box.querySelector('form');
  const message = box.querySelector<HTMLElement>('.taught-message');
  const date = box.querySelector<HTMLInputElement>('input[name="on"]');
  if (date) {
    date.value = today();
    date.max = today();
  }
  // Signed in, the learners answered at enrolment: no class counts, grade or province here.
  if (signedIn) box.querySelector<HTMLElement>('.signed-out')?.remove();
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const t: Taught = {
      lesson: box.dataset['taught'] ?? '',
      learners: Number(f.get('learners')),
      on: String(f.get('on') ?? '') || today(),
      grade: numberOrNull(f.get('grade')),
      province: String(f.get('province') ?? '') || null,
      girls: numberOrNull(f.get('girls')),
      boys: numberOrNull(f.get('boys')),
      signedIn
    };
    const say = (key: string) => {
      if (message) message.textContent = words[key] ?? '';
    };
    const [problem] = taughtProblems(t);
    if (problem) return say(problem === 'taught_too_many' ? 'tooMany' : 'error');
    const done = (o: Outcome) => {
      if (o === 'ok') {
        form.reset();
        if (date) date.value = today();
        say('thanks');
      } else if (o === 'staff') say('onlyStaff');
      else if (o === 'bad') say('error');
      else {
        writeTaught(store, [...readTaught(store), t]);
        form.reset();
        if (date) date.value = today();
        say('queued');
      }
    };
    if (!navigator.onLine) return done('retry');
    void send(t).then(done);
  });
  window.addEventListener('online', () => void sendWaiting());
  void sendWaiting();
}
