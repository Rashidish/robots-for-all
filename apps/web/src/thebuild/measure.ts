// How a drawn page of The Build fits (docs/specs/the-build.md TB-20), measured in the browser for
// the fit check on the drafts site (/build/fit/): the same rule as the +15% e2e test.

export interface PageMeasure {
  /** The page's height its words use, against the room above the page foot: 1 is full. */
  used: number;
  /** CSS pixels the words run below the room; 0 when they fit. */
  over: number;
  /** The longest word of each block whose words are wider than it (too long for its column). */
  wide: string[];
}

/** Measures one `.page` element of the Magazine. */
export function measurePage(pg: HTMLElement): PageMeasure {
  // The words stay above the page foot (folio, or the back cover's logo), which sits on the
  // bottom edge whatever is above it.
  const box = pg.getBoundingClientRect();
  const top = box.top + parseFloat(getComputedStyle(pg).paddingTop);
  const foot = pg.querySelector(':scope > .foot, :scope > .back-foot');
  const bottom = foot ? foot.getBoundingClientRect().top : box.bottom;
  let lowest = top;
  const wide: string[] = [];
  pg.querySelectorAll<HTMLElement>('*').forEach((el) => {
    const style = getComputedStyle(el);
    if (el.tagName === 'IMG' || style.position === 'absolute' || el.closest('.foot, .back-foot'))
      return;
    lowest = Math.max(lowest, el.getBoundingClientRect().bottom);
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
    if (own && style.display !== 'inline' && el.scrollWidth > el.clientWidth + 1)
      wide.push(
        (el.textContent ?? '')
          .split(/[\s\u00ad/-]+/)
          .reduce((a, b) => (b.length > a.length ? b : a), '')
      );
  });
  const room = Math.max(1, bottom - top);
  return {
    used: Math.round(((lowest - top) / room) * 100) / 100,
    over: Math.max(0, Math.round(lowest - bottom)),
    wide
  };
}
