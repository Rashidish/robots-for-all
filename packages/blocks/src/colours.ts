// Block colours (M3 spec §5): MakeCode for micro:bit's colours, made slightly darker only where
// white block text would fall below WCAG AA (4.5:1). Owner decision 2026-11-22.
export const CATEGORY_COLOURS = {
  basic: '#0073E2', // MakeCode #1E90FF
  input: '#CF00CF', // MakeCode #D400D4
  loops: '#008600', // MakeCode #00AA00
  logic: '#008182', // MakeCode #00A4A6
  variables: '#DC143C',
  math: '#9400D3',
  pins: '#B22222',
  led: '#5C2D91',
  motors: '#0D6477', // ours (brand petrol 2, owner 2026-12-07); MakeCode has no motor blocks in its core set
  music: '#E2281A', // MakeCode #E63022
  radio: '#E0008A', // MakeCode #E3008C
  text: '#966D09', // MakeCode #B8860B
  functions: '#3455DB',
  serial: '#002050',
  control: '#333333',
  neopixel: '#1F7E9D', // extension; MakeCode's NeoPixel #2699BF
  motordriver: '#0B2E33', // extension; brand deep ink (owner 2026-12-07)
  extensions: '#717171',
  advanced: '#333333',
  arrays: '#5A6368', // brand ink 2 (owner 2026-12-07; MakeCode #FF8000)
  images: '#7600A8',
  game: '#007A4B',
  ai: '#6A3FB5' // AI Lab (ours; MakeCode's ML extension is purple too)
} as const;

export type Category = keyof typeof CATEGORY_COLOURS;

/** WCAG contrast ratio between a colour and white. */
export function contrastWithWhite(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return 1.05 / (luminance + 0.05);
}
