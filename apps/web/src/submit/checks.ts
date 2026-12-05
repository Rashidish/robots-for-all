// Checks before handing in (submissions spec §3.4, §3.5): names in notes, and the answer-sheet
// code's shape. The app only suggests: the learner decides what to keep.

/** An answer-sheet code as printed (M5 step 5b): lesson id, optional language, six hex. */
export const SHEET_CODE = /^(p[1-3]|j)-[a-z]+-\d{2}-([a-z]{2,3}-)?[0-9a-f]{6}$/;

const NAME_PHRASES =
  /\b(my name is|i am called|i'm called|my surname|ngiyi|igama lami|ibizo lami)\b/i;

/**
 * True when the words seem to hold a name: a "my name is" phrase, or the nickname of anyone who
 * signed in on this phone (as a whole word).
 */
export function nameWarning(text: string, nicknames: readonly string[]): boolean {
  if (NAME_PHRASES.test(text)) return true;
  const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  return nicknames.some((n) => {
    const parts = n.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return parts.some((p) => p.length >= 3 && words.has(p));
  });
}
