import { expect, test, type Page } from './fixtures';

// Junior AI on a 360 px phone (docs/specs/ai-lab.md AI-23): from the Junior tab, a child teaches
// the computer circles and triangles with pictures (five dots each), taps Try it and draws a
// circle; the computer shows the circle's picture. Nothing is sent anywhere (AI-6).

async function draw(page: Page, points: [number, number][]) {
  const pad = page.getByTestId('ai-draw-pad');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no drawing pad');
  const at = ([x, y]: [number, number]) =>
    [box.x + (x / 300) * box.width, box.y + (y / 300) * box.height] as const;
  const [x0, y0] = at(points[0] ?? [0, 0]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const p of points.slice(1)) {
    const [x, y] = at(p);
    await page.mouse.move(x, y, { steps: 2 });
  }
  await page.mouse.up();
}

const circle = (r: number, k: number): [number, number][] =>
  Array.from({ length: 24 }, (_, i) => {
    const a = (i / 23) * Math.PI * 2 + k * 0.2;
    return [150 + r * Math.cos(a), 150 + r * Math.sin(a)];
  });
const triangle = (s: number, k: number): [number, number][] => {
  const corners: [number, number][] = [
    [150, 150 - s],
    [150 + s + k * 3, 150 + s],
    [150 - s, 150 + s],
    [150, 150 - s]
  ];
  return corners.flatMap(([x, y], i) => {
    const [nx, ny] = corners[i + 1] ?? [x, y];
    return i + 1 < corners.length
      ? Array.from({ length: 8 }, (_, j): [number, number] => [
          x + ((nx - x) * j) / 8,
          y + ((ny - y) * j) / 8
        ])
      : [[x, y] as [number, number]];
  });
};

test('a child teaches the computer two shapes and tries it', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(r.url());
  });
  await page.goto('/junior/');
  await page.getByTestId('junior-tile-ai').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Teach the computer', level: 1 })).toBeVisible();

  const ai = page.getByTestId('junior-ai');
  await ai.getByTestId('junior-ai-shapes').click();
  await expect(ai.getByTestId('junior-ai-try')).toBeDisabled();
  for (let k = 0; k < 5; k++) {
    await draw(page, circle(60 + k * 10, k));
    await ai.getByTestId('junior-ai-add').click();
  }
  await expect(ai.getByRole('img', { name: 'Examples: 5 / 5' })).toHaveCount(1);
  // Five circles: the triangle is picked next.
  await expect(ai.getByTestId('junior-ai-c2')).toHaveAttribute('aria-pressed', 'true');
  for (let k = 0; k < 5; k++) {
    await draw(page, triangle(60 + k * 8, k));
    await ai.getByTestId('junior-ai-add').click();
  }
  await ai.getByTestId('junior-ai-try').click();
  await draw(page, circle(90, 2));
  await expect(ai.getByTestId('junior-ai-guess')).toContainText('Circle');
  expect(sent).toEqual([]);

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
