import { describe, expect, it } from 'vitest';
import {
  retellStories,
  shapeProblems,
  storyCharacters,
  storyContentProblems,
  storyProps,
  storyScenes
} from './stories';

describe('stories content', () => {
  it('has all six scenes and twelve characters, and they pass the checks', () => {
    expect(storyContentProblems()).toEqual([]);
    expect(storyScenes().map((s) => s.id)).toEqual([
      'bush',
      'garden',
      'city',
      'neighbourhood',
      'classroom',
      'village'
    ]);
    expect(storyCharacters()).toHaveLength(12);
    expect(
      storyCharacters()
        .filter((c) => c.looks)
        .map((c) => c.id)
    ).toEqual(['girl', 'boy', 'stranger', 'teacher']);
  });

  it('refuses words, outside pictures, skin on an animal and unknown voices', () => {
    expect(
      shapeProblems(
        {
          id: 'dog',
          voice: 'lion',
          shapes: [
            { d: '<text>Hi</text>', fill: '#fff' },
            { d: 'M0 0h1z', fill: 'url(https://example.com/a.png)' },
            { d: 'M0 0h1z', fill: 'skin' }
          ]
        },
        'dog',
        'characters'
      )
    ).toEqual([
      'content/junior/stories/characters/dog.json: "voice" must be one of giant, mouse, robot, bee, boy, girl',
      'content/junior/stories/characters/dog.json: shape 1 must be a plain SVG path',
      'content/junior/stories/characters/dog.json: shape 2 fill must be a colour like #1c5fb8',
      'content/junior/stories/characters/dog.json: shape 3 fill must be a colour like #1c5fb8'
    ]);
    expect(shapeProblems({ id: 'moon', shapes: [] }, 'moon', 'scenes')).toEqual([
      'content/junior/stories/scenes/moon.json: not one of bush, garden, city, neighbourhood, classroom, village',
      'content/junior/stories/scenes/moon.json: "shapes" must have 1–40 shapes'
    ]);
  });
});

describe('Retell stories', () => {
  it('has the eight stories of spec §4, in order', () => {
    expect(retellStories().map((s) => s.id)).toEqual([
      'rhino-water',
      'busy-bee',
      'my-morning',
      'lost-ball',
      'robot-tidies',
      'say-no',
      'mouse-seeds',
      'tortoise-hare'
    ]);
    expect(storyProps().map((p) => p.id)).toEqual(['ball', 'bin', 'litter', 'seed']);
  });
});
