// Foundation lessons kept per member on the phone and removed when they may no longer open them
// (FO-12, FO-13; ADR-0028).
import { describe, expect, it } from 'vitest';
import {
  inLanguage,
  memoryCopies,
  openLesson,
  pictureSources,
  prune,
  type StoredLesson
} from './offline-lessons';

const LESSON: StoredLesson = {
  id: 'f-abcdef1234',
  foundation: 'Ubuntu Robotics Trust',
  front: { title: 'Wind-up turtle' },
  body: '## Predict\nWhat will it do?',
  updated_at: '2026-12-11T10:00:00Z'
};
const answer = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

describe('foundation lessons offline', () => {
  it('keeps a copy for the member who opened it, and only for them', async () => {
    const store = memoryCopies();
    const opened = await openLesson('f-abcdef1234', 'learner-a', 't', store, () =>
      answer(200, LESSON)
    );
    expect(opened).toEqual({ kind: 'lesson', lesson: LESSON, pictures: {}, offline: false });
    expect(await openLesson('f-abcdef1234', 'learner-a', 't', store, offline)).toEqual({
      kind: 'lesson',
      lesson: LESSON,
      pictures: {},
      offline: true
    });
    expect(await openLesson('f-abcdef1234', 'learner-b', 't', store, offline)).toEqual({
      kind: 'offline'
    });
  });

  it('deletes the copy when the lesson store says not found', async () => {
    const store = memoryCopies();
    await openLesson('f-abcdef1234', 'learner-a', 't', store, () => answer(200, LESSON));
    expect(
      await openLesson('f-abcdef1234', 'learner-a', 't', store, () => answer(404, {}))
    ).toEqual({ kind: 'not_found' });
    expect(await store.all('learner-a')).toEqual([]);
  });

  it('prunes copies the member may no longer open, and keeps them while offline', async () => {
    const store = memoryCopies();
    await store.put({ member: 'learner-a', id: 'f-abcdef1234', lesson: LESSON });
    await store.put({
      member: 'learner-a',
      id: 'f-0000000000',
      lesson: { ...LESSON, id: 'f-0000000000' }
    });
    await store.put({
      member: 'learner-b',
      id: 'f-0000000000',
      lesson: { ...LESSON, id: 'f-0000000000' }
    });
    expect(await prune('learner-a', 't', store, offline)).toBe(0);
    expect(await prune('learner-a', 't', store, () => answer(200, [{ id: 'f-abcdef1234' }]))).toBe(
      1
    );
    expect((await store.all('learner-a')).map((c) => c.id)).toEqual(['f-abcdef1234']);
    expect(await store.all('learner-b')).toHaveLength(1);
  });

  it('asks a signed-out reader to sign in', async () => {
    expect(
      await openLesson('f-abcdef1234', 'learner-a', 't', memoryCopies(), () => answer(401, {}))
    ).toEqual({ kind: 'signed_out' });
  });

  it('keeps the pictures with the copy, and an older one when a link fails (FO-c4a)', async () => {
    const store = memoryCopies();
    const withPictures = {
      ...LESSON,
      pictures: [
        { name: 'shell.webp', url: '/lesson-store/picture/k/shell.webp?e=1&s=a' },
        { name: 'crank.jpg', url: '/lesson-store/picture/k/crank.jpg?e=1&s=b' }
      ]
    };
    const opened = await openLesson('f-abcdef1234', 'learner-a', 't', store, (url) =>
      String(url).startsWith('/lesson-store/lesson/')
        ? answer(200, withPictures)
        : Promise.resolve(new Response(new Blob(['pixels of ' + String(url).slice(-16)])))
    );
    expect(opened.kind === 'lesson' && Object.keys(opened.pictures)).toEqual([
      'shell.webp',
      'crank.jpg'
    ]);
    // Next time one link fails: the picture kept before is used.
    const again = await openLesson('f-abcdef1234', 'learner-a', 't', store, (url) =>
      String(url).startsWith('/lesson-store/lesson/')
        ? answer(200, withPictures)
        : String(url).includes('crank')
          ? offline()
          : Promise.resolve(new Response(new Blob(['new'])))
    );
    expect(again.kind === 'lesson' && Object.keys(again.pictures).sort()).toEqual([
      'crank.jpg',
      'shell.webp'
    ]);
    const copy = await openLesson('f-abcdef1234', 'learner-a', 't', store, offline);
    expect(copy.kind === 'lesson' && (await copy.pictures['shell.webp']?.text())).toBe('new');
  });

  it('gives the page its pictures as data', async () => {
    expect(await pictureSources({ 'a.webp': new Blob(['RIFF']) })).toEqual({
      'a.webp': 'data:image/webp;base64,UklGRg=='
    });
  });

  it('shows a lesson in a translation, keeping the English facts (FO-c4b)', () => {
    const lesson: StoredLesson = {
      ...LESSON,
      front: {
        title: 'Wind-up turtle',
        grades: [4],
        parts: [{ item: 'straw', qty: 3, substitute: 'paper roll' }],
        safety: { adult_help: true, notes: ['Careful'] }
      },
      translations: [
        {
          lang: 'zu',
          words: { title: 'Ufudu', parts: [{ item: 'utshani' }], safety_notes: ['Qaphela'] },
          body: '## Bikezela',
          stale: true
        }
      ]
    };
    expect(inLanguage(lesson, 'zu')).toEqual({
      front: {
        title: 'Ufudu',
        grades: [4],
        parts: [{ item: 'utshani', qty: 3 }],
        safety: { adult_help: true, notes: ['Qaphela'] }
      },
      body: '## Bikezela',
      lang: 'zu',
      stale: true
    });
    expect(inLanguage(lesson, 'xh')).toMatchObject({ lang: 'en', body: LESSON.body });
  });
});
