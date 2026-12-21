import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PICTURE_WIDTH, worldPicture } from './world-picture';

const world = (id: string) =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, '../../../../content/worlds', `${id}.json`), 'utf8')
  );

describe('mission board pictures (TB-4)', () => {
  it('draws a world as the simulator does, as a small SVG without words', () => {
    const svg = worldPicture(world('dark-tunnel'));
    expect(svg).toMatch(new RegExp(`^<svg [^>]*viewBox="0 0 ${PICTURE_WIDTH} 192"`));
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('#087e8b');
    expect(svg).not.toMatch(/<text|<script|href=/);
    expect(svg.length).toBeLessThan(20_000);
  });

  it('draws every published world', () => {
    for (const id of ['art-floor', 'grid-delivery', 'bump-maze']) {
      expect(worldPicture(world(id))).toMatch(/<svg[\s\S]*<\/svg>$/);
    }
  });
});
