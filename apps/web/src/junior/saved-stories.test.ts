import { describe, expect, it } from 'vitest';
import type { Story } from '../../../../packages/sim/src/stories';
import { MAX_SAVED, removeStory, SAVED_KEY, savedStories, saveStory } from './saved-stories';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};
const story = (scene: Story['scene'] = 'city'): Story => ({
  scene,
  cast: [{ character: 'robot', at: [1, 3], row: [{ card: 'east', times: 2 }] }]
});

describe('saved stories', () => {
  it('saves, lists newest first, replaces by id and removes', () => {
    const s = memory();
    const a = saveStory(s, 'free', story('city'), 1);
    const b = saveStory(s, 'free', story('bush'), 2);
    if (typeof a === 'string' || typeof b === 'string') throw new Error('not saved');
    expect(savedStories(s, 'free').map((x) => x.story.scene)).toEqual(['bush', 'city']);
    saveStory(s, 'free', story('garden'), 3, a.id);
    expect(savedStories(s, 'free').map((x) => [x.id, x.story.scene])).toEqual([
      [a.id, 'garden'],
      [b.id, 'bush']
    ]);
    removeStory(s, 'free', b.id);
    expect(savedStories(s, 'free')).toHaveLength(1);
  });

  it('keeps each learner on the phone apart, and allows 10 each', () => {
    const s = memory();
    for (let i = 0; i < MAX_SAVED; i++)
      expect(typeof saveStory(s, 'l1', story(), i)).toBe('object');
    expect(saveStory(s, 'l1', story(), 99)).toBe('full');
    expect(typeof saveStory(s, 'l2', story(), 100)).toBe('object');
    expect(savedStories(s, 'l2')).toHaveLength(1);
    // Changing one of the 10 is still allowed.
    const first = savedStories(s, 'l1')[0];
    expect(typeof saveStory(s, 'l1', story('bush'), 101, first?.id)).toBe('object');
  });

  it('leaves out anything broken, and copes with no storage', () => {
    const s = memory();
    s.setItem(
      SAVED_KEY,
      JSON.stringify({ free: [{ id: 'x', savedAt: 1, story: { scene: 'moon', cast: [] } }] })
    );
    expect(savedStories(s, 'free')).toEqual([]);
    s.setItem(SAVED_KEY, 'not json');
    expect(savedStories(s, 'free')).toEqual([]);
    expect(saveStory(null, 'free', story(), 1)).toBe('blocked');
    expect(savedStories(null, 'free')).toEqual([]);
  });
});
