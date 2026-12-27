// The wall of fame page on the phone (NG-e2a): who is signed in (the learner using the phone now,
// or the adult), their wall name and the class boards they may open, through /db/ (migrations
// 0529, 0530). Words come from the page (data-words, data-labels), so no message bundle loads here.
import { browserClient } from '../account/client';
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import { sendWaitingStars } from './send-browser';
import {
  boardView,
  readBoardRows,
  readMyWall,
  type BoardLine,
  type MyBoard,
  type MyWall
} from './wall';
import { randomWallName, readWallName, wallNameText, type WallWords } from './wall-words';

const root = document.querySelector<HTMLElement>('[data-wall]');

/** Whoever is signed in on this phone: the learner using it now, else the adult. */
async function signedIn(): Promise<{ token: string; learner: string | null } | null> {
  try {
    const now = Date.now();
    const learner = currentLearner(window.sessionStorage, now);
    if (learner) {
      const s = (await liveSessions(browserStore(), now / 1000)).find(
        (x) => x.learnerId === learner
      );
      if (s) return { token: s.token, learner };
    }
    const adult = (await browserClient().session())?.accessToken;
    return adult ? { token: adult, learner: null } : null;
  } catch {
    return null;
  }
}

class Refused extends Error {}

async function rpc(t: string, fn: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Refused(String(res.status));
  const text = await res.text();
  return text ? (JSON.parse(text) as unknown) : null;
}

function show(state: 'loading' | 'signed-out' | 'offline' | null) {
  for (const el of root?.querySelectorAll<HTMLElement>('[data-state]') ?? [])
    el.hidden = el.dataset['state'] !== state;
}

async function start(el: HTMLElement) {
  const words = JSON.parse(el.dataset['words'] ?? '{}') as WallWords;
  const labels = JSON.parse(el.dataset['labels'] ?? '{}') as Record<string, string>;
  const say = (key: string, n?: string | number, name?: string) =>
    (labels[key] ?? key)
      .replace('{n}', String(n ?? ''))
      .replace('{name}', name ?? '')
      .replace('{class}', name ?? '');

  const who = await signedIn();
  if (!who) return show('signed-out');
  const t = who.token;
  void sendWaitingStars();
  let wall: MyWall | null;
  try {
    wall = readMyWall(await rpc(t, 'my_nuggets_wall', {}));
  } catch (err) {
    return show(err instanceof Refused ? 'signed-out' : 'offline');
  }
  if (!wall) return show('offline');
  show(null);

  const shown = el.querySelector<HTMLElement>('[data-board]');
  // The board last opened, opened again once the learner's wall name changes.
  let opened: MyBoard | null = null;
  const reopen = () => {
    if (opened && shown) void openBoard(t, opened, shown, words, say);
  };
  if (wall.learner && who.learner) learnerName(el, t, who.learner, wall, words, say, reopen);

  const section = el.querySelector<HTMLElement>('[data-boards-section]');
  const list = el.querySelector<HTMLElement>('[data-boards]');
  if (!section || !list || !shown) return;
  section.hidden = false;
  const none = el.querySelector<HTMLElement>('[data-no-boards]');
  if (none) none.hidden = wall.boards.length > 0;
  for (const b of wall.boards) {
    const li = document.createElement('li');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'button';
    open.textContent = say('showBoard', undefined, b.name);
    open.addEventListener('click', () => {
      opened = b;
      void openBoard(t, b, shown, words, say);
    });
    li.append(open);
    if (b.staff) li.append(whoSees(t, b, say));
    list.append(li);
  }
  const first = wall.boards[0];
  if (wall.boards.length === 1 && first) {
    opened = first;
    void openBoard(t, first, shown, words, say);
  }
}

type Say = (key: string, n?: string | number, name?: string) => string;

function learnerName(
  el: HTMLElement,
  t: string,
  learner: string,
  wall: MyWall,
  words: WallWords,
  say: Say,
  saved: () => void
) {
  const section = el.querySelector<HTMLElement>('[data-learner]');
  const form = el.querySelector<HTMLFormElement>('[data-name-form]');
  const text = el.querySelector<HTMLElement>('[data-name-text]');
  const said = el.querySelector<HTMLElement>('[data-name-said]');
  const remove = el.querySelector<HTMLButtonElement>('[data-remove]');
  if (!section || !form || !text || !said || !remove) return;
  section.hidden = false;
  const note = el.querySelector<HTMLElement>('[data-hidden-note]');
  if (note) note.hidden = !wall.hidden;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const setName = (n: MyWall['name']) => {
    text.textContent = n ? say('nameIs', undefined, wallNameText(n, words)) : say('noName');
    remove.hidden = !n;
    if (n) {
      field('adjective').value = n.adjective;
      field('animal').value = n.animal;
      field('number').value = String(n.number);
    }
  };
  setName(wall.name);
  el.querySelector<HTMLButtonElement>('[data-pick]')?.addEventListener('click', () => {
    const n = randomWallName();
    field('adjective').value = n.adjective;
    field('animal').value = n.animal;
    field('number').value = String(n.number);
  });
  const save = async (n: MyWall['name']) => {
    said.textContent = '';
    try {
      await rpc(t, 'set_nuggets_wall_name', {
        p_learner: learner,
        p_adjective: n?.adjective ?? null,
        p_animal: n?.animal ?? null,
        p_number: n?.number ?? null
      });
      setName(n);
      saved();
      said.textContent = say('saved');
    } catch {
      said.textContent = say('error');
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = readWallName({
      adjective: field('adjective').value,
      animal: field('animal').value,
      number: Number(field('number').value)
    });
    if (n) void save(n);
    else said.textContent = say('error');
  });
  remove.addEventListener('click', () => void save(null));
}

function whoSees(t: string, b: MyBoard, say: Say): HTMLElement {
  const form = document.createElement('form');
  form.className = 'wall-who';
  const label = document.createElement('label');
  label.textContent = say('who');
  const select = document.createElement('select');
  for (const [value, key] of [
    ['staff', 'whoStaff'],
    ['class', 'whoClass']
  ] as const) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = say(key);
    o.selected = b.who === value;
    select.append(o);
  }
  label.append(select);
  const button = document.createElement('button');
  button.type = 'submit';
  button.textContent = say('saveWho');
  const said = document.createElement('span');
  said.setAttribute('role', 'status');
  form.append(label, button, said);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    said.textContent = '';
    rpc(t, 'set_class_nuggets_board', { p_class: b.class, p_who: select.value }).then(
      () => (said.textContent = say('saved')),
      () => (said.textContent = say('error'))
    );
  });
  return form;
}

async function openBoard(t: string, b: MyBoard, shown: HTMLElement, words: WallWords, say: Say) {
  shown.replaceChildren();
  let rows: BoardLine[];
  try {
    rows = readBoardRows(await rpc(t, 'nuggets_class_board', { p_class: b.class }));
  } catch {
    shown.textContent = say('error');
    return;
  }
  const view = boardView(rows);
  const heading = document.createElement('h3');
  heading.textContent = b.name;
  const count = document.createElement('p');
  count.textContent = say(view.ranked ? 'takingPart' : 'small', view.takingPart);
  shown.append(heading, count);
  if (view.ranked) {
    const template = root?.querySelector<HTMLTemplateElement>('[data-board-table]');
    const table = template?.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
    const body = table?.querySelector('tbody');
    if (table && body) {
      for (const r of view.rows) {
        const tr = document.createElement('tr');
        if (r.me) tr.dataset['me'] = 'true';
        const name = r.name ? wallNameText(r.name, words) : '';
        for (const cell of [
          r.place === null ? '' : String(r.place),
          r.me ? `${name} ${say('you')}`.trim() : name,
          String(r.stars)
        ]) {
          const td = document.createElement('td');
          td.textContent = cell;
          tr.append(td);
        }
        body.append(tr);
      }
      shown.append(table);
    }
  }
  if (view.mine !== null && !view.ranked) {
    const mine = document.createElement('p');
    mine.textContent = say('yourStars', view.mine);
    shown.append(mine);
  }
}

if (root) void start(root);
