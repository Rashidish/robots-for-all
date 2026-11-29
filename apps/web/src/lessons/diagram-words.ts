// Pictures carry no words (translate-templates-and-programs spec §2.5, machines FR-11,
// electronics EL-14): only numbered callouts, explained in translated text, and markings printed
// on real parts, which are the same in every language.

/** Markings allowed in a diagram: numbers, pins, board and part names, voltages, signs. */
const ALLOWED = [
  /^\d+$/, // callouts and counts
  /^P\d{1,2}$/, // micro:bit pins
  /^(GND|VCC|3V)$/,
  /^[AB](-I[AB])?$/, // motor driver terminals A, B, A-IA …
  /^(L9110S|SG90|micro:bit)$/, // names printed on the parts
  /^\d+(\.\d+)? ?(V|mm|cm)$/, // 3 V, 50 mm
  /^\d+ ?× ?AA$/, // battery packs
  /^[+−×]$/
];

/** The words in an SVG's <text> that are not allowed markings. */
export function diagramWords(svg: string): string[] {
  return [...svg.matchAll(/<text\b[^>]*>([^<]*)</g)]
    .map((m) => (m[1] ?? '').trim())
    .filter((t) => t !== '' && !ALLOWED.some((re) => re.test(t)));
}
