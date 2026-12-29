// The gold line-art set (app pages revamp v1.1, docs/design/revamp/art): the kit's SVGs, used
// exactly as handed over (copied to revamp/art and checked against the kit by line-art.test.ts).
// LineArt.astro draws them inline. Every shape gets pathLength="1" so the .rfa-draw utility can
// draw it in, except a shape that is dashed in the drawing (the line follower's track), which
// keeps its own dashes.
import car from './revamp/art/car.svg?raw';
import follower from './revamp/art/follower.svg?raw';
import gears from './revamp/art/gears.svg?raw';
import mpho from './revamp/art/mpho.svg?raw';
import nugget from './revamp/art/nugget.svg?raw';

import { LINE_ART_NAMES, type LineArtName } from './line-art-names';

export { LINE_ART_NAMES, type LineArtName };

const FILES: Record<LineArtName, string> = { car, mpho, follower, nugget, gears };

export interface LineArtSvg {
  viewBox: string;
  /** The drawing's shapes, as markup for the inside of the <svg>. */
  inner: string;
}

/** One pass: the markup with each comment cut out (an unclosed one drops the rest). */
function cutComments(markup: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const open = markup.indexOf('<!--', at);
    if (open < 0) return out + markup.slice(at);
    out += markup.slice(at, open);
    const close = markup.indexOf('-->', open + 4);
    if (close < 0) return out;
    at = close + 3;
  }
}

/** The markup with every comment taken out, again until none is left (CodeQL: incomplete
 * multi-character sanitization), without a regular expression. */
function withoutComments(markup: string): string {
  let out = cutComments(markup);
  while (out.includes('<!--')) out = cutComments(out);
  return out;
}

/** The viewBox and inner markup of a kit SVG, with pathLength="1" on each shape it may draw in. */
export function parseArt(svg: string): LineArtSvg {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 240 150';
  const inner = withoutComments(
    svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  ).replace(
    /<(path|circle|ellipse|rect)\b([^>]*?)(\/?)>/g,
    (all, tag: string, attrs: string, end: string) =>
      /stroke-dasharray/.test(attrs) ? all : `<${tag}${attrs} pathLength="1"${end}>`
  );
  return { viewBox, inner };
}

export function lineArt(name: LineArtName): LineArtSvg {
  return parseArt(FILES[name]);
}
