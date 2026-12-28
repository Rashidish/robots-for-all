import { describe, expect, it } from 'vitest';
import { editorIcon } from './icons';

describe("the code editor's icons (CE-R1)", () => {
  it('draws each in the current colour at its size, hidden from screen readers', () => {
    for (const name of [
      'back',
      'more',
      'usb',
      'undo',
      'redo',
      'run',
      'close',
      'search',
      'down'
    ] as const) {
      const svg = editorIcon(name, 24);
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain('width="24"');
      expect(svg).not.toMatch(/#087e8b/i);
      expect(svg.match(/<svg/g)).toHaveLength(1);
    }
  });
});
