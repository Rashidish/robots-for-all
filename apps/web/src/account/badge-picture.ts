// A child's badge wall as a picture (badge wall spec BW-4): drawn on the parent's phone on a canvas
// and saved as a PNG, never sent to us. The layout is worked out here so it can be tested; the
// drawing itself needs a browser.

/** Petrol and white from the corporate identity (docs/brand.md). */
const PETROL = '#087e8b';
const INK = '#0b2e33';

export const WIDTH = 1080;
const COLUMNS = 3;
const MARGIN = 60;
const HEADER = 200;
const CELL_H = 330;
const FOOTER = 90;
const ART_W = 180;
const ART_H = 216;

export interface Cell {
  id: string;
  x: number;
  y: number;
  name: string;
  date: string;
}

/** Where each badge goes: three to a row, under a header, above a footer. */
export function layout(badges: readonly { id: string; name: string; date: string }[]): {
  width: number;
  height: number;
  cells: Cell[];
} {
  const cellW = (WIDTH - MARGIN * 2) / COLUMNS;
  const rows = Math.max(1, Math.ceil(badges.length / COLUMNS));
  const cells = badges.map((b, i) => ({
    ...b,
    x: MARGIN + (i % COLUMNS) * cellW + cellW / 2,
    y: HEADER + Math.floor(i / COLUMNS) * CELL_H
  }));
  return { width: WIDTH, height: HEADER + rows * CELL_H + FOOTER, cells };
}

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** Draws the wall and returns it as a PNG, or null where the phone can't draw pictures. */
export async function drawWall(
  title: string,
  footer: string,
  badges: readonly { id: string; name: string; date: string }[]
): Promise<Blob | null> {
  const { width, height, cells } = layout(badges);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);
  g.fillStyle = PETROL;
  g.fillRect(0, 0, width, 140);
  g.fillStyle = '#ffffff';
  g.font = 'bold 56px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(title, width / 2, 70, width - MARGIN * 2);
  const art = await Promise.all(cells.map((c) => load(`/badges/${c.id}.svg`)));
  cells.forEach((c, i) => {
    const img = art[i];
    if (img) g.drawImage(img, c.x - ART_W / 2, c.y, ART_W, ART_H);
    g.fillStyle = INK;
    g.font = 'bold 30px sans-serif';
    g.fillText(c.name, c.x, c.y + ART_H + 34, (WIDTH - MARGIN * 2) / COLUMNS - 16);
    g.font = '26px sans-serif';
    g.fillText(c.date, c.x, c.y + ART_H + 72);
  });
  g.fillStyle = PETROL;
  g.font = 'bold 30px sans-serif';
  g.fillText(footer, width / 2, height - FOOTER / 2);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

/** A safe file name for the picture: letters, digits and dashes only. */
export const pictureName = (nickname: string) =>
  `${
    nickname
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'badges'
  }-badge-wall.png`;
