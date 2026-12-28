import { describe, expect, it } from 'vitest';
import { BOARD_KEY, markBoardDone, readBoardDone, withGiven } from './board';

function memory(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v)
  };
}

describe('the program sent to a real board (NG-14)', () => {
  const mazeProgram = 'MAZE = []\nprint(MAZE)\n';
  const postsProgram = 'POSTS = []\nprint(POSTS)\n';

  it('writes the maze shown into the MAZE line, like a run on screen', () => {
    const sent = withGiven(
      mazeProgram,
      { givenMap: true },
      { maze: { size: 4, seed: 1 }, posts: null }
    );
    expect(sent).not.toContain('MAZE = []');
    expect(sent.split('\n')[0]).toMatch(/^MAZE = \["/);
    expect(sent.split('\n')[1]).toBe('print(MAZE)');
  });

  it('writes the numbers on the posts shown into the POSTS line', () => {
    const sent = withGiven(postsProgram, { givenPosts: true }, { maze: null, posts: [30, 12, 21] });
    expect(sent.split('\n')[0]).toBe('POSTS = [30, 12, 21]');
  });

  it('leaves any other program as it is', () => {
    expect(withGiven(mazeProgram, null, { maze: { size: 2, seed: 1 }, posts: [1] })).toBe(
      mazeProgram
    );
    expect(withGiven(mazeProgram, {}, { maze: { size: 2, seed: 1 }, posts: [1] })).toBe(
      mazeProgram
    );
  });
});

describe('done on a real board, on this phone (NG-2, NG-5)', () => {
  it('keeps each Nugget once', () => {
    const s = memory();
    expect(readBoardDone(s)).toEqual([]);
    expect(markBoardDone(s, 'find-the-way')).toEqual(['find-the-way']);
    expect(markBoardDone(s, 'find-the-way')).toEqual(['find-the-way']);
    expect(markBoardDone(s, 'six-posts')).toEqual(['find-the-way', 'six-posts']);
    expect(readBoardDone(s)).toEqual(['find-the-way', 'six-posts']);
  });

  it('leaves out anything broken', () => {
    const s = memory();
    s.data.set(BOARD_KEY, '{not json');
    expect(readBoardDone(s)).toEqual([]);
    s.data.set(BOARD_KEY, JSON.stringify({ a: 1 }));
    expect(readBoardDone(s)).toEqual([]);
    s.data.set(BOARD_KEY, JSON.stringify(['ok-one', 7, '<script>', 'ok-one']));
    expect(readBoardDone(s)).toEqual(['ok-one']);
    expect(markBoardDone(s, 'Bad Id')).toEqual(['ok-one']);
  });

  it('works without a store', () => {
    expect(readBoardDone(null)).toEqual([]);
    expect(markBoardDone(null, 'find-the-way')).toEqual(['find-the-way']);
  });
});
