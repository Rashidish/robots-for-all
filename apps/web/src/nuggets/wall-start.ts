// The wall of fame on /nuggets/ for a signed-in learner (nuggets NG-e2b; NG-31, NG-35, NG-36,
// NG-38): pick a wall name from our words (never typed, so it can't be a real name, a school, a
// place or a phone number) and see the class boards their teacher opened for the class. The
// server works out each board (migrations 0551, 0552); this only shows it. Nobody signed in on
// this phone, or offline: the section stays hidden.
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import {
  boardLines,
  randomWallName,
  readBoard,
  readWallName,
  wallNameText,
  type BoardLine
} from './wall';

type Post = (fn: string, body: Record<string, unknown>) => Promise<unknown>;

function poster(token: string): Post {
  return async (fn, body) => {
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    return text ? (JSON.parse(text) as unknown) : null;
  };
}

function wordsOf(section: HTMLElement): (key: string) => string {
  const words = new Map<string, string>();
  for (const o of section.querySelectorAll<HTMLOptionElement>('option[data-key]'))
    words.set(o.dataset['key'] as string, o.textContent ?? '');
  return (key) => words.get(key) ?? section.dataset[key] ?? '';
}

function lineItem(line: BoardLine, word: (k: string) => string): HTMLLIElement {
  const li = document.createElement('li');
  if (line.me) li.dataset['me'] = 'true';
  const place = document.createElement('span');
  place.className = 'place';
  place.textContent = line.place === null ? '' : String(line.place);
  const name = document.createElement('span');
  name.textContent = line.name ? wallNameText(line.name, word) : '';
  if (line.me) name.textContent += ` (${word('you')})`;
  const stars = document.createElement('span');
  stars.className = 'wall-stars';
  stars.textContent = word('stars').replace('{n}', String(line.stars));
  li.append(place, name, stars);
  return li;
}

async function showBoard(
  holder: HTMLElement,
  cls: { id: string; name: string },
  post: Post,
  word: (k: string) => string
): Promise<void> {
  const board = readBoard(await post('nuggets_class_board', { p_class: cls.id }));
  const box = document.createElement('section');
  box.setAttribute('data-testid', 'wall-board');
  const h = document.createElement('h3');
  h.textContent = word('board').replace('{class}', cls.name);
  const count = document.createElement('p');
  count.textContent = word('takingPart').replace('{n}', String(board.takingPart));
  box.append(h, count);
  if (board.small) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.setAttribute('data-testid', 'wall-small');
    p.textContent = word('small');
    box.append(p);
    if (board.mine) {
      const mine = document.createElement('p');
      mine.textContent = word('yourStars').replace('{n}', String(board.mine.stars));
      box.append(mine);
    }
  } else {
    const { lines, after } = boardLines(board);
    const ol = document.createElement('ol');
    ol.className = 'wall-board';
    for (const l of lines) ol.append(lineItem(l, word));
    box.append(ol);
    if (after) {
      const p = document.createElement('p');
      p.setAttribute('data-testid', 'wall-your-place');
      p.textContent = word('yourPlace').replace('{place}', String(after.place ?? ''));
      box.append(p);
    }
  }
  holder.append(box);
}

async function start(section: HTMLElement): Promise<void> {
  const learner = currentLearner(window.sessionStorage, Date.now());
  if (!learner || !navigator.onLine) return;
  const live = await liveSessions(browserStore(), Date.now() / 1000);
  const me = live.find((s) => s.learnerId === learner);
  if (!me) return;
  const post = poster(me.token);
  const word = wordsOf(section);
  const raw = (await post('my_nuggets_wall', {})) as {
    classes?: { id: string; name: string }[];
  } | null;
  if (!raw) return;

  const form = section.querySelector<HTMLFormElement>('form');
  const yours = section.querySelector<HTMLElement>('[data-wall-yours]');
  const status = section.querySelector<HTMLElement>('[data-wall-status]');
  const boards = section.querySelector<HTMLElement>('[data-wall-boards]');
  if (!form || !yours || !status || !boards) return;
  const field = (n: string) => form.elements.namedItem(n) as HTMLSelectElement;

  const showName = (raw: unknown) => {
    const name = readWallName(raw);
    yours.textContent = name
      ? word('yours').replace('{name}', wallNameText(name, word))
      : word('none');
    // No name yet: the picker starts from a random one, which the learner can change.
    const pick = name ?? randomWallName();
    field('adjective').value = pick.adjective;
    field('animal').value = pick.animal;
    field('number').value = String(pick.number);
  };
  showName(raw);

  const drawBoards = async () => {
    boards.replaceChildren();
    const classes = Array.isArray(raw.classes) ? raw.classes : [];
    if (classes.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.setAttribute('data-testid', 'wall-no-boards');
      p.textContent = word('noBoards');
      boards.append(p);
      return;
    }
    for (const c of classes) {
      if (typeof c?.id === 'string' && typeof c.name === 'string')
        await showBoard(boards, c, post, word).catch(() => undefined);
    }
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    status.textContent = '';
    const pick = {
      adjective: field('adjective').value,
      animal: field('animal').value,
      number: Number(field('number').value)
    };
    void post('set_nuggets_wall_name', {
      p_learner: learner,
      p_adjective: pick.adjective,
      p_animal: pick.animal,
      p_number: pick.number
    })
      .then(async () => {
        showName(pick);
        status.textContent = word('saved');
        await drawBoards();
      })
      .catch(() => {
        status.textContent = word('error');
      });
  });

  section.hidden = false;
  await drawBoards();
}

const section = document.querySelector<HTMLElement>('[data-wall]');
if (section) void start(section).catch(() => undefined);
