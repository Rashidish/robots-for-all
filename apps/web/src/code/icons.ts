// The code editor's icons (code editor redesign CE-2, CE-5): the brand's Lucide icons from
// brand/icons (docs/brand.md §5b), each imported on its own, so the editor doesn't bring every
// mapped icon with it. Drawn inline in the current colour, like iconSvg() in brand-icons.ts.
import back from '../../../../brand/icons/icon_back.svg?raw';
import close from '../../../../brand/icons/icon_close.svg?raw';
import down from '../../../../brand/icons/icon_down.svg?raw';
import more from '../../../../brand/icons/icon_more.svg?raw';
import redo from '../../../../brand/icons/icon_redo.svg?raw';
import run from '../../../../brand/icons/icon_run.svg?raw';
import search from '../../../../brand/icons/icon_search.svg?raw';
import undo from '../../../../brand/icons/icon_undo.svg?raw';
import usb from '../../../../brand/icons/icon_usb.svg?raw';

const ICONS = { back, close, down, more, redo, run, search, undo, usb } as const;
export type EditorIcon = keyof typeof ICONS;

/** The icon as inline SVG in the current colour, hidden from screen readers, `size` pixels. */
export function editorIcon(name: EditorIcon, size: number): string {
  const body = ICONS[name].replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size)}" height="${String(size)}" ` +
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    body +
    '</svg>'
  );
}
