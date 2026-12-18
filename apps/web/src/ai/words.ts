// The word trainer's numbers (docs/specs/ai-lab.md AI-9): a typed message becomes WORD_FEATURES
// numbers. Each word is hashed into one of WORD_FEATURES buckets and counted, then the counts are
// scaled so long and short messages compare fairly. The model never holds the words themselves,
// only these counts, so a model in a program carries no message text. The text stays in memory
// on the page until the box is cleared (AI-6, AI-9).

/** Buckets each message is counted into (the model's limit is 64 numbers per sample). */
export const WORD_FEATURES = 64;
/** A message longer than this is cut: enough for a text message. */
export const MAX_MESSAGE = 280;

/** Lower-case words of letters and numbers, in any alphabet; a plural "s" is dropped. */
export function words(text: string): string[] {
  return (
    text
      .slice(0, MAX_MESSAGE)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/** FNV-1a: a small, fixed hash, the same on every phone. */
export function bucket(word: string, n = WORD_FEATURES): number {
  let h = 0x811c9dc5;
  for (const ch of word) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % n;
}

/** A message's numbers, or null when it has no words. */
export function wordFeatures(text: string): number[] | null {
  const ws = words(text);
  if (!ws.length) return null;
  const out = Array.from({ length: WORD_FEATURES }, () => 0);
  for (const w of ws) out[bucket(w)] = (out[bucket(w)] ?? 0) + 1;
  const size = Math.sqrt(out.reduce((a, v) => a + v * v, 0));
  return out.map((v) => v / size);
}
