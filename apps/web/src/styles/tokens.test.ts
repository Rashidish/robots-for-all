// Checks every text/background pair in tokens.css meets WCAG 2.2 AA (4.5:1), in light and dark mode.
import { describe, expect, it } from 'vitest';
import css from './tokens.css?raw';
import stageCss from './tokens-stage.css?raw';

function colours(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)) {
    out[m[1] as string] = m[2] as string;
  }
  return out;
}

const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
// The landing page's stage tokens (tokens-stage.css) are always dark: the same in both modes.
const stage = colours(stageCss);
const light = { ...colours(css.slice(0, darkStart)), ...stage };
const dark = { ...light, ...colours(css.slice(darkStart)), ...stage };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// Brand v1.3 (docs/brand.md): white on petrol 1 is large text only (24 px and up), so 3 : 1.
const pairs: [fg: string, bg: string, min: number][] = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surface-2', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  ['muted', 'surface-2', 4.5],
  ['link', 'bg', 4.5],
  ['link', 'surface', 4.5],
  ['accent', 'bg', 4.5],
  ['accent', 'surface', 4.5],
  ['on-accent', 'accent', 4.5],
  ['on-banner', 'banner', 3],
  ['on-banner', 'banner-schools', 4.5],
  ['on-banner', 'banner-families', 4.5],
  ['on-soft', 'soft', 4.5],
  ['on-soft', 'soft-2', 4.5],
  ['on-gold', 'gold', 4.5],
  ['on-gold', 'gold-tint', 4.5],
  ['on-gold', 'gold-wash', 4.5], // the code editor's mission strip (CE-3)
  ['on-banner', 'brand', 4.5],
  ['on-banner', 'banner-clubs', 4.5],
  ['on-banner', 'on-tint-courses', 4.5], // the Foundation button
  ['ink', 'tint', 4.5],
  ['on-tint', 'tint', 4.5],
  ['muted', 'tint', 4.5], // the landing page's featured makers strip (LP-10)
  ['text', 'tint', 4.5],
  ['on-tint-schools', 'tint-schools', 4.5],
  ['on-tint-clubs', 'tint-clubs', 4.5],
  ['on-tint-courses', 'tint-courses', 4.5],
  ['on-tint-junior', 'tint-junior', 4.5],
  // The shared frame (all pages revamp APR-1, APR-7, APR-9): the gold label and white title on the
  // header glass (both stops), on the ticket, and ink on the Start here strip.
  ['on-glass-label', 'glass', 4.5],
  ['on-glass-label', 'glass-2', 4.5],
  ['on-glass', 'glass', 4.5],
  ['on-glass', 'glass-2', 4.5],
  ['on-ticket-label', 'ticket', 4.5],
  ['on-ticket-label', 'ticket-2', 4.5],
  ['on-glass-label', 'stage', 4.5],
  ['on-glass', 'stage', 4.5],
  // The light petrol-grey page (owner's mock-up): body text, muted text, links and errors.
  ['text', 'page', 4.5],
  ['muted', 'page', 4.5],
  ['link', 'page', 4.5],
  ['error', 'page', 4.5],
  ['on-glass', 'ticket', 4.5],
  ['text', 'start-strip', 4.5],
  // Text on the light petrol-grey page (owner's mock-up): petrol, links, muted and body text.
  ['accent', 'page', 4.5],
  ['link', 'page', 4.5],
  ['muted', 'page', 4.5],
  ['text', 'page', 4.5],
  ['ink', 'start-strip', 4.5],
  // The big screen (big screen CI v1.1 §1), always dark.
  ['screen-text', 'screen-bg', 4.5],
  ['screen-text', 'screen-card', 4.5],
  ['screen-muted', 'screen-bg', 4.5],
  ['screen-muted', 'screen-card', 4.5],
  ['screen-accent', 'screen-bg', 4.5],
  ['screen-accent', 'screen-card', 4.5],
  ['screen-text', 'screen-edge', 4.5],
  // The landing page's hero stage (landing redesign LP-2), always dark.
  ['on-stage', 'stage', 4.5],
  ['on-stage', 'stage-top', 4.5],
  ['on-stage-muted', 'stage', 4.5],
  ['on-stage-muted', 'stage-top', 4.5],
  ['on-stage-gold', 'stage', 4.5],
  ['on-stage-gold', 'stage-top', 4.5],
  ['stage-edge', 'stage', 3],
  ['on-stage', 'stair-1', 4.5],
  ['on-stage', 'stair-2', 4.5],
  ['on-stage', 'stair-3', 4.5],
  ['on-stage', 'stair-4', 4.5],
  ['on-stage', 'stair-5', 4.5],
  ['on-ink', 'ink', 4.5],
  ['on-ink-link', 'ink', 4.5],
  ['on-ink-muted', 'ink', 4.5],
  ['error', 'bg', 4.5],
  ['error', 'surface', 4.5],
  ['control', 'bg', 3], // form field edges (WCAG 1.4.11)
  ['control', 'surface', 3],
  ['focus', 'bg', 3] // focus indicators need 3:1 (WCAG 2.4.13 / 1.4.11)
];

describe.each([
  ['light', light],
  ['dark', dark]
])('%s mode colours', (_mode, palette) => {
  it.each(pairs)('%s on %s meets %s:1', (fg, bg, min) => {
    const a = palette[fg];
    const b = palette[bg];
    expect(a, `--color-${fg} missing`).toBeDefined();
    expect(b, `--color-${bg} missing`).toBeDefined();
    expect(contrast(a as string, b as string)).toBeGreaterThanOrEqual(min);
  });
});

// Only the corporate identity's colours (docs/brand.md §2; CLAUDE.md §10), and never orange.
const BRAND = new Set([
  '#ffffff',
  '#f6f7f8',
  '#e1e4e6',
  '#1e2a2c',
  '#5a6368',
  '#087e8b',
  '#06606a',
  '#2d919c',
  '#0d6477',
  '#0e6f6c',
  '#52a5ae',
  '#74b9bd',
  '#0b2e33',
  '#f7c11a',
  '#3b2e05',
  '#3a3214',
  '#ffe7a3',
  '#fff6d6', // gold wash: the code editor's mission strip (brand v1.34, code editor redesign CE-3)
  // Small-tag tints and their deep colours (brand §2.3).
  '#e0f0f2',
  '#e8f5ec',
  '#1f5a33',
  '#e6f0fb',
  '#1c4c80',
  '#efedfb',
  '#463c8f',
  '#fbf4dc',
  '#6e5108',
  // Dark mode (brand §2.4) and the grey that keeps dark-mode lines and fields visible.
  '#0f1a1c',
  '#172427',
  '#e8f0f1',
  '#7fc9d0',
  '#b4c3c5',
  '#2f4246',
  '#8fa3a6',
  // The big screen's card edge and secondary text (big screen CI v1.1 §1).
  '#2a3b3e',
  '#a9babd',
  // The newsletters only (brand §10): the night palette and section colours of The Build.
  '#0a1630',
  '#16305a',
  '#24508a',
  '#f7c11a',
  '#3b2e05',
  '#b9b0f2',
  '#2b2466',
  '#74b9bd',
  '#0b2e33',
  // The landing page's hero stage and staircase (brand §2.5, landing redesign LP-2).
  '#061a1d',
  '#09292e',
  '#bfdadc',
  '#267d90',
  '#1f7586',
  '#156876',
  '#0d5a66',
  '#084b55',
  // The shared frame (all pages revamp APR-1, APR-5, APR-7, brand §12): the header glass, the
  // ticket's tear line and the Start here strip.
  '#085560',
  '#f5f9fa',
  '#eef4f5', // the page (owner's mock-up, 2026-12-29)
  '#0a5c6c', // the header gradient's second stop (APR-1)
  '#ffcf33', // light gold: small gold text on petrol (AA)
  '#c9dde0',
  '#fff6d6',
  // Errors only (brand §2.6), light and dark.
  '#b3261e',
  '#f2b8b5',
  // The app pages revamp kit v1.1 (docs/design/revamp/README.md §2, owner 2026-12-29).
  '#0a5866',
  '#0d5b6b',
  '#0f3e44',
  '#13697a',
  '#1d7887',
  '#2a8296',
  '#9cc7cc',
  '#d7eef0',
  '#e6f1f2',
  '#eef5f6'
]);
describe('brand colours', () => {
  it("uses only the corporate identity's colours", () => {
    const used = [...css.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase());
    expect(used.filter((c) => !BRAND.has(c))).toEqual([]);
  });
});

// Every colour token a screen asks for exists, so no screen falls back to a colour of its own.
const sources = import.meta.glob(['../components/**/*.{svelte,astro}', '../pages/**/*.astro'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;
describe('colour tokens used by screens', () => {
  it('are all defined in tokens.css', () => {
    const missing: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      for (const m of text.matchAll(/var\(--color-([a-z0-9-]+)/g)) {
        if (!((m[1] as string) in light)) missing.push(`${file}: --color-${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
