// The robot world's colours stand out on its floor (WCAG 2.2 non-text contrast, 3 : 1), and the
// robot and its trail use the brand's petrols, never orange (docs/brand.md §2.1).
import { describe, expect, it } from 'vitest';
import { WORLD_COLOURS } from './world-draw';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('robot world colours', () => {
  it.each(['dark', 'tunnel', 'zone', 'line', 'wall', 'target', 'robot', 'trail', 'pen'] as const)(
    '%s meets 3 : 1 on the floor',
    (name) => {
      expect(contrast(WORLD_COLOURS[name], WORLD_COLOURS.floor)).toBeGreaterThanOrEqual(3);
    }
  );
  it('draws the robot and its trail in brand petrol', () => {
    expect(WORLD_COLOURS.robot).toBe('#087e8b');
    expect(WORLD_COLOURS.trail).toBe('#2d919c');
  });
});
