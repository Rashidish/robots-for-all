import { describe, expect, it } from 'vitest';
import {
  BOARDS,
  boardWindow,
  cost,
  editorLink,
  fileHref,
  filterable,
  inLanguage,
  LIST_KEY,
  loadBoards,
  loadList,
  levelKey,
  loadProject,
  loadWords,
  monthName,
  projectHref,
  projectIdFrom,
  projectKey,
  type PublicCard,
  randRange,
  remixFrom,
  remixProgram,
  remixShareHref,
  titleKey,
  wordsKey
} from './library';

const ID = 'a'.repeat(32);
const prices = { 'hobby-motor': [15, 25] as [number, number], skewer: [1, 1] as [number, number] };
const card: PublicCard = {
  id: ID,
  title: 'Nodding rhino',
  description: '',
  difficulty: 1,
  phase: 1,
  grades: [3, 4],
  machines: ['crank'],
  electronics: [],
  parts: [
    { part: 'hobby-motor', qty: 1 },
    { part: 'skewer', qty: 3 },
    { part: 'not-in-catalogue', qty: 2 }
  ],
  adult_help: false,
  photo: null,
  has_program: false,
  credit_name: 'Thandi',
  credit_org: null,
  published_at: '2026-12-09T10:00:00Z'
};

function memory() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v)
  };
}

const answer = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const noSignal = (async () => {
  throw new TypeError('offline');
}) as unknown as typeof fetch;

describe('community project addresses (PL-b2)', () => {
  it('reads the project from /project/<id>/ or ?id=, and nothing else', () => {
    expect(projectIdFrom(`/project/${ID}/`, '')).toBe(ID);
    expect(projectIdFrom(`/zu/project/${ID}/`, '')).toBe(ID);
    expect(projectIdFrom('/project-page/', `?id=${ID}`)).toBe(ID);
    expect(projectIdFrom('/project/../etc/', '')).toBeNull();
    expect(projectIdFrom('/project-page/', '?id=<script>')).toBeNull();
    expect(projectHref(ID, 'en')).toBe(`/project/${ID}/`);
    expect(projectHref(ID, 'zu')).toBe(`/zu/project/${ID}/`);
    expect(fileHref(ID, 'b1')).toBe(`/files/library/${ID}/b1`);
  });
});

describe('cost and the shared filter bar (PL-5)', () => {
  it('adds catalogue prices, leaving unknown parts out', () => {
    expect(cost(card.parts, prices)).toEqual([18, 28]);
    expect(randRange([18, 28])).toBe('R18–R28');
    expect(randRange([5, 5])).toBe('R5');
  });

  it('gives the filter bar the cheapest cost, topics and parts', () => {
    expect(filterable(card, prices)).toEqual({
      grades: [3, 4],
      mechanism: '',
      cost: 18,
      machines: ['crank'],
      parts: ['hobby-motor', 'skewer', 'not-in-catalogue']
    });
  });
});

describe('reading and keeping projects (offline once opened)', () => {
  it('keeps the list and shows the kept copy with no signal', async () => {
    const store = memory();
    expect(await loadList(answer([card]), store)).toEqual({ data: [card], offline: false });
    expect(store.kept.has(LIST_KEY)).toBe(true);
    expect(await loadList(noSignal, store)).toEqual({ data: [card], offline: true });
    expect(await loadList(noSignal, memory())).toBeNull();
  });

  it('keeps each project opened; a project that is not published is null', async () => {
    const store = memory();
    const project = { ...card, photos: [], program: null, safety_notes: [], version: 1, steps: [] };
    expect((await loadProject(answer(project), store, ID))?.data.title).toBe('Nodding rhino');
    expect(store.kept.has(projectKey(ID))).toBe(true);
    expect((await loadProject(noSignal, store, ID))?.offline).toBe(true);
    expect(await loadProject(answer(null), memory(), ID)).toBeNull();
    expect(await loadProject(answer({ message: 'no' }, 500), memory(), ID)).toBeNull();
  });
});

describe('Open in the code editor', () => {
  it('passes the program inside the link, as starter programs do', () => {
    const text = '{"format":"robot-for-all-program","name":"Rhino ü"}';
    const link = editorLink(text, 'en');
    expect(link).toMatch(/^\/code\/#open=[A-Za-z0-9_-]+$/);
    const open = link.slice('/code/#open='.length).replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(open), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe(text);
    expect(editorLink(text, 'zu')).toMatch(/^\/zu\/code\/#open=/);
  });
});

describe('Make my own version (PL-7)', () => {
  it('renames the program as the remixer’s copy, keeping everything else', () => {
    const text = '{"format":"robot-for-all-program","version":1,"name":"Rhino","blocks":{"a":1}}';
    expect(JSON.parse(remixProgram(text, 'My version of Rhino'))).toEqual({
      format: 'robot-for-all-program',
      version: 1,
      name: 'My version of Rhino',
      blocks: { a: 1 }
    });
    expect(JSON.parse(remixProgram(text, 'x'.repeat(80))).name).toHaveLength(60);
    expect(remixProgram('not json', 'Mine')).toBe('not json');
    expect(remixProgram('[1]', 'Mine')).toBe('[1]');
  });

  it('reads the project to remix from My projects’ link', () => {
    expect(remixShareHref(ID, 'en')).toBe(`/projects/mine/?remix=${ID}`);
    expect(remixShareHref(ID, 'zu')).toBe(`/zu/projects/mine/?remix=${ID}`);
    expect(remixFrom(`?remix=${ID}`)).toBe(ID);
    expect(remixFrom('?remix=../x')).toBeNull();
    expect(remixFrom('')).toBeNull();
  });
});

describe('the featured shelf (PL-8)', () => {
  it('names the month a project was featured', () => {
    expect(monthName('2026-12-01', 'en')).toBe('December 2026');
    expect(monthName('nonsense', 'en')).toBe('');
  });
});

describe('maker levels and titles (PL-13, PL-15)', () => {
  it('names levels 1 to 5 and titles 0 to 4', () => {
    expect(levelKey(0)).toBeNull();
    expect(levelKey(1)).toBe('project_level_tinkerer');
    expect(levelKey(5)).toBe('project_level_inventor');
    expect(levelKey(6)).toBeNull();
    expect(titleKey(0)).toBe('project_title_spark');
    expect(titleKey(4)).toBe('project_title_legend');
    expect(titleKey(9)).toBe('project_title_legend');
  });
});

describe('top makers boards (PL-16)', () => {
  const seasons = [
    { id: 'one', from: '2027-01-13', to: '2027-12-08' },
    { id: 'two', from: '2028-01-12', to: '2028-12-06' }
  ];
  it('shows the season running, else the last one ended, else the calendar year', () => {
    expect(boardWindow(seasons, '2027-06-01')).toEqual({
      season: 'one',
      from: '2027-01-13',
      to: '2027-12-08'
    });
    expect(boardWindow(seasons, '2027-12-20').season).toBe('one');
    expect(boardWindow(seasons, '2029-03-01').season).toBe('two');
    expect(boardWindow(seasons, '2026-12-09')).toEqual({
      season: null,
      from: '2026-01-01',
      to: '2026-12-31'
    });
    expect(BOARDS).toHaveLength(6);
  });

  it('asks for the dates and keeps the boards for offline reading', async () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: kept.set.bind(kept) };
    const bodies: string[] = [];
    const ok = (async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body));
      return new Response(JSON.stringify({ adults: [] }));
    }) as typeof fetch;
    const window = { from: '2027-01-13', to: '2027-12-08' };
    expect(await loadBoards(ok, store, window)).toEqual({ data: { adults: [] }, offline: false });
    expect(bodies).toEqual(['{"p_from":"2027-01-13","p_to":"2027-12-08"}']);
    const down = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    expect(await loadBoards(down, store, window)).toEqual({ data: { adults: [] }, offline: true });
  });
});

describe('translated titles and descriptions (PL-d2)', () => {
  const words = { [ID]: { title: 'Ubhejane onikizayo', description: 'Incazelo' } };
  it('uses reviewed words in the reader’s language and says which language they are', () => {
    expect(inLanguage(card, words, 'zu')).toMatchObject({
      title: 'Ubhejane onikizayo',
      description: 'Incazelo',
      wordsLang: 'zu'
    });
    expect(inLanguage({ ...card, id: 'b'.repeat(32) }, words, 'zu')).toMatchObject({
      title: 'Nodding rhino',
      wordsLang: 'en'
    });
    expect(inLanguage(card, null, 'en').wordsLang).toBe('en');
  });
  it('loads them once per language, keeps them offline, and never for English', async () => {
    const store = memory();
    expect(await loadWords(answer(words), store, 'en')).toBeNull();
    expect(await loadWords(answer(words), store, 'zu')).toEqual(words);
    expect(store.kept.has(wordsKey('zu'))).toBe(true);
    expect(await loadWords(noSignal, store, 'zu')).toEqual(words);
    expect(await loadWords(noSignal, memory(), 'zu')).toBeNull();
  });
});
