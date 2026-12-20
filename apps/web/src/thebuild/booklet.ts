// Booklet to print (docs/specs/the-build.md TB-13): the order a saddle-stitched booklet prints
// in. Each A4 sheet carries two A5 pages a side, printed on both sides and flipped on the short
// edge; the sheets nest and fold in the middle. For 8 pages: sheet 1 is 8 | 1 on the front and
// 2 | 7 on the back, sheet 2 is 6 | 3 and 4 | 5. For the 4-page special edition: 4 | 1 and 2 | 3.

export interface Side {
  sheet: number;
  side: 'front' | 'back';
  /** The A5 page on the left half, then the right half. */
  left: number;
  right: number;
}

/** Pages in printing order; `pages` must be a multiple of 4. */
export function impose(pages: number): Side[] {
  if (pages < 4 || pages % 4 !== 0)
    throw new Error(`a booklet needs a multiple of 4 pages, not ${pages}`);
  const out: Side[] = [];
  for (let i = 0; i < pages / 4; i++) {
    const sheet = i + 1;
    out.push({ sheet, side: 'front', left: pages - 2 * i, right: 1 + 2 * i });
    out.push({ sheet, side: 'back', left: 2 + 2 * i, right: pages - 1 - 2 * i });
  }
  return out;
}

/** A4 sheets of paper for one copy of the booklet (paper use PU-1). */
export const bookletSheets = (pages: number) => Math.ceil(pages / 4);

/** The issue's print item: "the-build-2027-02-learners", or "-s1-" for a special edition. */
export const printItem = (month: string, special: number, edition: 'learners' | 'adults') =>
  `the-build-${month}${special ? `-s${special}` : ''}-${edition}`;

/**
 * The adult edition's pages (TB-14): its blocks, measured at A5, packed in order into pages of
 * `capacity` (the same unit as `heights`). A block never splits; one taller than a page gets a page
 * of its own. A block marked `keepWithNext` (a headline) moves to the next page rather than end
 * one. Returns each page's block indexes.
 */
export function paginate(
  heights: readonly number[],
  capacity: number,
  keepWithNext: readonly boolean[] = []
): number[][] {
  const pages: number[][] = [];
  let page: number[] = [];
  let used = 0;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i] ?? 0;
    const next = keepWithNext[i] ? (heights[i + 1] ?? 0) : 0;
    if (page.length > 0 && used + h + next > capacity) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(i);
    used += h;
  }
  if (page.length > 0) pages.push(page);
  return pages;
}

/** The booklet's page count: a cover, the content pages and a back page, up to a multiple of 4. */
export const paddedPages = (contentPages: number) => Math.ceil((contentPages + 2) / 4) * 4;
