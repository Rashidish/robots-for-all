// "From your class" on /nuggets/ (nuggets NG-7, NG-h1): the Nuggets the signed-in learner's
// teachers and coaches made for their classes, each opening in the code editor with the same kind
// of link a built Nugget has. The last list is kept on the phone, so it still shows offline.
// Nobody signed in on this phone: the section stays hidden.
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import { classNuggetLink, fetchClassNuggets, keptClassNuggets } from './builder';

async function start(section: HTMLElement): Promise<void> {
  const learner = currentLearner(window.sessionStorage, Date.now());
  if (!learner) return;
  let list = keptClassNuggets(window.localStorage, learner);
  if (navigator.onLine) {
    const live = await liveSessions(browserStore(), Date.now() / 1000);
    const me = live.find((s) => s.learnerId === learner);
    if (me) list = await fetchClassNuggets(window.localStorage, learner, me.token, fetch);
  }
  const ul = section.querySelector('ul');
  if (!ul || list.length === 0) return;
  const code = section.dataset['code'] ?? '/code/';
  const tipWord = section.dataset['tip'] ?? '';
  for (const n of list) {
    const li = document.createElement('li');
    li.dataset['classNugget'] = n.id;
    const a = document.createElement('a');
    a.href = code + classNuggetLink(n).slice('/code/'.length);
    a.textContent = n.title;
    const tip = document.createElement('span');
    tip.className = 'muted';
    // The teacher's own words, always as text.
    tip.textContent = `${tipWord}: ${n.tip}`;
    li.append(a, tip);
    ul.append(li);
  }
  section.hidden = false;
}

const section = document.querySelector<HTMLElement>('[data-class-nuggets]');
if (section) void start(section).catch(() => undefined);
