// Submissions SUB-1b: the version history, the run check, the code file, and the hand-in outbox
// (sent with the learner's own session, text first, then files; safe to repeat; offline-safe).
import { describe, expect, it } from 'vitest';
import { codeFile, type Draft, MAX_CODE_BYTES, readDraft, type Version } from './program';
import { runVerdict } from './run';
import { addVersion, MAX_VERSIONS, writeDraft } from './versions';
import { type HandIn, handInId, type HandInStore, sendHandIns } from './outbox';

describe('version history (§3.1)', () => {
  it('adds changed code, replaces quick edits, ignores repeats and keeps the first', () => {
    let h: Version[] = addVersion([], 'a', 0);
    h = addVersion(h, 'a', 1000);
    expect(h).toHaveLength(1);
    h = addVersion(h, 'b', 120_000);
    h = addVersion(h, 'c', 130_000); // within a minute: replaces b
    expect(h.map((v) => v.code)).toEqual(['a', 'c']);
    for (let i = 0; i < 100; i++) h = addVersion(h, `v${i}`, 200_000 + i * 120_000);
    expect(h).toHaveLength(MAX_VERSIONS);
    expect(h[0]?.code).toBe('a');
    expect(h.at(-1)?.code).toBe('v99');
  });
});

describe('run check (§3.1)', () => {
  it('runs after 3 s without an error; an error means it does not run', () => {
    expect(runVerdict('', 1000)).toBeNull();
    expect(runVerdict('hello\n', 3000)).toBe(true);
    expect(
      runVerdict('Traceback (most recent call last):\n  File "main.py", line 3\nNameError', 500)
    ).toBe(false);
  });
});

describe('the draft the editor leaves for the hand-in screen', () => {
  it('is read back by the hand-in screen', () => {
    const kept = new Map<string, string>();
    const store = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v)
    };
    const d: Draft = {
      lesson: 'p2-mcu-01',
      name: 'Blink',
      file: '{}',
      history: [],
      ran: null,
      savedAt: 1
    };
    expect(writeDraft(store, d)).toBe(true);
    expect(readDraft(store, 'p2-mcu-01')).toEqual(d);
    expect(readDraft(store, 'p2-mcu-02')).toBeNull();
  });
});

describe('the code file', () => {
  const draft = (history: Version[]): Draft => ({
    lesson: 'p2-mcu-01',
    name: 'Blink',
    file: JSON.stringify({ format: 'robot-for-all-program', version: 1, name: 'Blink' }),
    history,
    ran: { at: 5, ok: true },
    savedAt: 6
  });

  it('holds the program, versions and run check, and drops old versions to fit', () => {
    const small = JSON.parse(codeFile(draft([{ at: 1, code: 'x' }]))) as Record<string, unknown>;
    expect(small).toMatchObject({ format: 'robot-for-all-hand-in', lesson: 'p2-mcu-01' });
    const big = Array.from({ length: 30 }, (_, i) => ({ at: i, code: 'y'.repeat(10_000) + i }));
    const text = codeFile(draft(big));
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(MAX_CODE_BYTES);
    const kept = (JSON.parse(text) as { history: Version[] }).history;
    expect(kept[0]?.at).toBe(0);
    expect(kept.at(-1)?.at).toBe(29);
  });
});

function memoryStore(list: HandIn[]): HandInStore & { list: HandIn[] } {
  return {
    list,
    async pending(learner) {
      return list.filter((h) => h.learner_id === learner);
    },
    async put(h) {
      const i = list.findIndex((x) => x.id === h.id);
      if (i >= 0) list[i] = h;
      else list.push(h);
    },
    async remove(id) {
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
    }
  };
}

const LEARNER = '11111111-1111-4111-8111-111111111111';
async function handIn(learner = LEARNER): Promise<HandIn> {
  const at = '2026-12-05T10:00:00.000Z';
  return {
    id: await handInId(learner, 'p2-mcu-01', at),
    learner_id: learner,
    lesson: 'p2-mcu-01',
    recorded_at: at,
    items: [{ type: 'notes', prompt: 'made', body: 'A blinking heart.' }],
    files: [{ type: 'code', position: 8, text: '{"a":1}', meta: { runs: true, source: 'editor' } }],
    textSent: false,
    filesSent: []
  };
}

describe('the hand-in outbox (ADR-0014)', () => {
  it('sends the text, then the files, with the learner’s session, then forgets it', async () => {
    const store = memoryStore([await handIn()]);
    const calls: { url: string; auth: string; upload?: string }[] = [];
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      const h = init?.headers as Record<string, string>;
      calls.push({
        url: String(url),
        auth: h.authorization ?? '',
        ...(h['x-rfa-upload'] ? { upload: h['x-rfa-upload'] } : {})
      });
      return new Response('{}', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    const r = await sendHandIns(store, LEARNER, 'tok', doFetch);
    expect(r).toEqual({ sent: 1, left: 0, signedOut: false, full: false });
    expect(calls.map((c) => [c.url, c.auth])).toEqual([
      ['/db/rest/v1/rpc/hand_in', 'Bearer tok'],
      ['/files/upload', 'Bearer tok']
    ]);
    expect(JSON.parse(calls[1]?.upload ?? '{}')).toMatchObject({ type: 'code', position: 8 });
    expect(store.list).toEqual([]);
  });

  it('keeps it when offline mid-way, and resumes with only what is left', async () => {
    const store = memoryStore([await handIn()]);
    let online = true;
    const urls: string[] = [];
    const doFetch = (async (url: RequestInfo | URL) => {
      if (!online) throw new TypeError('offline');
      urls.push(String(url));
      online = false; // cut off after the text
      return new Response('1', { status: 200 });
    }) as typeof fetch;
    expect((await sendHandIns(store, LEARNER, 'tok', doFetch)).left).toBe(1);
    expect(store.list[0]?.textSent).toBe(true);
    online = true;
    const again = (async (url: RequestInfo | URL) => {
      urls.push(String(url));
      return new Response('{}', { status: 201 });
    }) as typeof fetch;
    expect((await sendHandIns(store, LEARNER, 'tok', again)).sent).toBe(1);
    expect(urls).toEqual(['/db/rest/v1/rpc/hand_in', '/files/upload']);
  });

  it('never sends another learner’s work; says when to sign in or when storage is full', async () => {
    const other = await handIn('22222222-2222-4222-8222-222222222222');
    const store = memoryStore([other]);
    const none = (async () => {
      throw new Error('must not send');
    }) as typeof fetch;
    expect((await sendHandIns(store, LEARNER, 'tok', none)).sent).toBe(0);

    const mine = memoryStore([await handIn()]);
    const refused = (async () => new Response('', { status: 401 })) as typeof fetch;
    expect((await sendHandIns(mine, LEARNER, 'tok', refused)).signedOut).toBe(true);
    const full = (async (url: RequestInfo | URL) =>
      new Response('{}', { status: String(url).includes('files') ? 507 : 200 })) as typeof fetch;
    expect(await sendHandIns(mine, LEARNER, 'tok', full)).toMatchObject({ full: true, left: 1 });
    // MOD-g4bi: the school or club's storage, said apart from the learner's own.
    const schoolFull = (async (url: RequestInfo | URL) =>
      String(url).includes('files')
        ? new Response('{"error":"school storage full"}', { status: 507 })
        : new Response('{}', { status: 200 })) as typeof fetch;
    expect(await sendHandIns(mine, LEARNER, 'tok', schoolFull)).toMatchObject({
      full: 'school',
      left: 1
    });
  });
});

describe('Collect mode (SUB-2b)', () => {
  it('sends a teacher’s hand-in for a team to collect_hand_in with the teacher’s session', async () => {
    const TEACHER = '33333333-3333-4333-8333-333333333333';
    const h: HandIn = {
      ...(await handIn(TEACHER)),
      items: [],
      collect: { class_id: 'c1', learner_ids: ['l1', 'l2'], built_working: true }
    };
    const store = memoryStore([h]);
    const calls: { url: string; auth: string; body: unknown }[] = [];
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      const head = init?.headers as Record<string, string>;
      calls.push({
        url: String(url),
        auth: head.authorization ?? '',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null
      });
      return new Response('{}', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    expect(await sendHandIns(store, TEACHER, 'teacher-tok', doFetch)).toMatchObject({ sent: 1 });
    expect(calls[0]).toMatchObject({
      url: '/db/rest/v1/rpc/collect_hand_in',
      auth: 'Bearer teacher-tok',
      body: { p_class: 'c1', p_learners: ['l1', 'l2'], p_built_working: true, p_files: 1 }
    });
    expect(calls[1]?.url).toBe('/files/upload');
  });
});

describe('a school task (SUB-3b2)', () => {
  it('goes to hand_in_task; a refused one stays with its reason and doesn’t hold up the rest', async () => {
    const task: HandIn = {
      ...(await handIn()),
      id: 'task-1',
      lesson: '',
      recorded_at: '2026-12-05T09:00:00.000Z',
      allocation: 'a1'
    };
    const store = memoryStore([task, await handIn()]);
    const calls: { url: string; body: unknown }[] = [];
    let refuse = true;
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(url),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null
      });
      if (String(url).endsWith('hand_in_task') && refuse)
        return new Response(
          JSON.stringify({ message: 'The due date has passed: ask your teacher' }),
          {
            status: 400
          }
        );
      return new Response('{}', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    expect(await sendHandIns(store, LEARNER, 'tok', doFetch)).toMatchObject({ sent: 1, left: 1 });
    expect(calls[0]).toMatchObject({
      url: '/db/rest/v1/rpc/hand_in_task',
      body: { p_id: 'task-1', p_allocation: 'a1', p_files: 1 }
    });
    expect(calls[0]?.body).not.toHaveProperty('p_lesson');
    expect(calls.map((c) => c.url).slice(1)).toEqual(['/db/rest/v1/rpc/hand_in', '/files/upload']);
    expect(store.list).toMatchObject([
      { id: 'task-1', textSent: false, refused: 'The due date has passed: ask your teacher' }
    ]);
    // The teacher gives a second opportunity: it goes next time.
    refuse = false;
    expect(await sendHandIns(store, LEARNER, 'tok', doFetch)).toMatchObject({ sent: 1, left: 0 });
    expect(store.list).toEqual([]);
  });
});

describe('Collect for a school task (SUB-3b3)', () => {
  it('goes to collect_task with the allocation, the learners and the teacher’s session', async () => {
    const TEACHER = '33333333-3333-4333-8333-333333333333';
    const h: HandIn = {
      ...(await handIn(TEACHER)),
      lesson: '',
      items: [],
      allocation: 'a1',
      collect: { class_id: 'c1', learner_ids: ['l1', 'l2'], built_working: true }
    };
    const store = memoryStore([h]);
    const calls: { url: string; body: unknown }[] = [];
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(url),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null
      });
      return new Response('{}', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    expect(await sendHandIns(store, TEACHER, 'teacher-tok', doFetch)).toMatchObject({ sent: 1 });
    expect(calls[0]).toMatchObject({
      url: '/db/rest/v1/rpc/collect_task',
      body: { p_allocation: 'a1', p_learners: ['l1', 'l2'], p_built_working: true, p_files: 1 }
    });
    expect(calls[0]?.body).not.toHaveProperty('p_class');
  });
});

describe('a photo with faces after the face blur is back on (SUB-1c2)', () => {
  it('is dropped, not retried for ever; the rest of the hand-in is sent', async () => {
    const h = await handIn();
    h.files.push({
      type: 'photo',
      position: 9,
      bytes: new Uint8Array([1, 2, 3]),
      meta: { face_check: 'off', description: 'The whole robot' }
    });
    const store = memoryStore([h]);
    const doFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const upload = (init?.headers as Record<string, string>)['x-rfa-upload'] ?? '';
      if (upload.includes('"photo"'))
        return new Response('{"error":"face check: faces must be blurred; add the photo again"}', {
          status: 400
        });
      return new Response('{}', { status: 201 });
    }) as typeof fetch;
    expect(await sendHandIns(store, LEARNER, 'tok', doFetch)).toMatchObject({ sent: 1, left: 0 });
    expect(store.list).toEqual([]);
  });
});

describe('checks before handing in (§3.4, §3.5)', () => {
  it('suggests removing names', async () => {
    const { nameWarning, SHEET_CODE } = await import('./checks');
    expect(nameWarning('My name is Thandi and I built it', [])).toBe(true);
    expect(nameWarning('Sipho helped me turn the crank', ['Sipho M', 'Lu'])).toBe(true);
    expect(nameWarning('We tested it twice and it worked', ['Sipho M', 'Lu'])).toBe(false);
    expect(SHEET_CODE.test('p2-mcu-01-81feed')).toBe(true);
    expect(SHEET_CODE.test('p2-mcu-01-zu-81feed')).toBe(true);
    expect(SHEET_CODE.test('hello')).toBe(false);
  });
});
