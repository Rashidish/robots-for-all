import { describe, expect, it } from 'vitest';
import { cameFrom, noteLink } from './back';

const store = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k)
  };
};
const lesson = { path: '/lessons/p2-motor-01/', title: 'Go and stop' };
const topic = { path: '/electronics/dc-motor/', title: 'DC motor' };

describe('back to where I came from', () => {
  it('a page opened by a link on our site remembers where the link was', () => {
    const s = store();
    noteLink(s, topic, lesson.path);
    expect(cameFrom(s, lesson, 'navigate')).toEqual(topic);
  });

  it('a reload keeps the answer; the note is used once', () => {
    const s = store();
    noteLink(s, topic, lesson.path);
    cameFrom(s, lesson, 'navigate');
    expect(cameFrom(s, lesson, 'reload')).toEqual(topic);
    expect(cameFrom(s, lesson, 'navigate')).toBeNull();
  });

  it('no answer for a typed address, another page, or the browser Back button', () => {
    const s = store();
    expect(cameFrom(s, lesson, 'navigate')).toBeNull();
    noteLink(s, topic, '/lessons/p1-crank-01/');
    expect(cameFrom(s, lesson, 'navigate')).toBeNull();
    noteLink(s, topic, lesson.path);
    expect(cameFrom(s, lesson, 'back_forward')).toBeNull();
  });

  it('blocked or broken storage gives no answer and never throws', () => {
    const broken = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      }
    };
    noteLink(broken, topic, lesson.path);
    expect(cameFrom(broken, lesson, 'navigate')).toBeNull();
  });
});
