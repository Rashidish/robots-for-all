// The picture key under a topic picture (owner report, 2026-12-16): the alt text already names
// each numbered callout, as in "A person (1) locked out beside a phone". Shown under the picture
// with the numbers as round marks, so nobody has to scroll down to find what 1, 2 and 3 are.

export type KeyPart = { text: string } | { numbers: string[] };

// "(1)", "(1 and 2)", "(1, 2)", "(1–3)": brackets holding only numbers and joining words.
const MARKS = /\((\d+(?:\s*(?:,|and|&|–|-)\s*\d+)*)\)/g;

/** The alt text split into words and numbered marks, in order. */
export function pictureKey(alt: string): KeyPart[] {
  const parts: KeyPart[] = [];
  let at = 0;
  for (const match of alt.matchAll(MARKS)) {
    const start = match.index;
    const text = alt.slice(at, start).replace(/\s+$/, '');
    if (text) parts.push({ text });
    parts.push({ numbers: match[1]?.match(/\d+/g) ?? [] });
    at = start + match[0].length;
  }
  const rest = alt.slice(at);
  if (rest) parts.push({ text: rest });
  return parts;
}

/** Whether the alt text names any numbered callout (only then is the key shown). */
export function hasCallouts(alt: string): boolean {
  return pictureKey(alt).some((part) => 'numbers' in part);
}
