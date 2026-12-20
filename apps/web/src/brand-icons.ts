// The brand's icons (docs/brand.md §5b): Lucide (ISC licence) SVGs in brand/icons, chosen by
// label through brand/icons/icons.json so every screen uses the same icon for the same thing.
// Drawn inline in the current text colour, so they follow petrol, dark mode and focus.
import map from '../../../brand/icons/icons.json';

const files = import.meta.glob('../../../brand/icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

export type IconName = Lowercase<(typeof map.icons)[number]['label']>;

/** The icon's file name in brand/icons for a label such as "lessons". */
export function iconFile(name: string): string | undefined {
  return map.icons.find((icon) => icon.label.toLowerCase() === name)?.file;
}

/**
 * The icon as inline SVG: current colour, hidden from screen readers; no fixed size unless one
 * is given (in pixels, for both width and height).
 */
export function iconSvg(name: IconName, size?: number): string {
  const file = iconFile(name);
  const raw = file ? files[`../../../brand/icons/${file}`] : undefined;
  if (!raw) throw new Error(`No brand icon for "${name}"`);
  const body = raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" ' +
    (size ? `width="${String(size)}" height="${String(size)}" ` : '') +
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    body +
    '</svg>'
  );
}

/** The bottom menu's icons (BottomNav), drawn from /icons/nav.svg#<name>. */
export const NAV_ICONS = [
  'home',
  'lessons',
  'code',
  'machines',
  'menu',
  'learn',
  'profile',
  'inbox'
] as const satisfies readonly IconName[];

/** One SVG sprite of the bottom menu's icons, each a <symbol> in the current text colour. */
export function navSprite(): string {
  const symbols = NAV_ICONS.map((name) =>
    iconSvg(name)
      .replace(/^<svg[^>]*>/, `<symbol id="${name}" viewBox="0 0 24 24">`)
      .replace(/<\/svg>$/, '</symbol>')
  ).join('');
  // Stroke and fill come from BottomNav's CSS: a <use> copy inherits from the page, not the sprite.
  return `<svg xmlns="http://www.w3.org/2000/svg">${symbols}</svg>`;
}
