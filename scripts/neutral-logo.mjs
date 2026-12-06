// The on-screen micro:bit without the micro:bit logo mark (BRAND-1); used by vendor-simulator.mjs.
/**
 * The board's touch logo is drawn as the micro:bit logo mark; we never show that logo
 * (CLAUDE.md §10, docs/kit-design-rules.md §3). Keeps the #Logo group (the simulator listens to
 * it for touches) and its focus outline, and draws a plain round touch pad instead. Fails if
 * upstream changes the group, so a new release can't bring the logo back unnoticed.
 */
export function neutralLogo(svg) {
  const group = /(<g id="Logo"[^>]*>)([\s\S]*?)(\n\s*<\/g>)/;
  const m = group.exec(svg);
  if (!m) throw new Error('The board has no <g id="Logo"> to replace');
  const outline = /<rect class="outline"[^>]*\/>/.exec(m[2]);
  if (!outline) throw new Error('The Logo group has no focus outline');
  const pad =
    `\n  ${outline[0]}` +
    '\n  <circle class="touch-pad" cx="23" cy="15.4" r="13" fill="#1a1a1a" stroke-width="0"/>' +
    '\n  <circle class="touch-pad" cx="23" cy="15.4" r="9" fill="none" stroke="#c9a85b" stroke-width="2"/>';
  return svg.replace(group, `$1${pad}$3`);
}
