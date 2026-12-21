// The reading view's settings (docs/specs/the-build.md TB-12, TB-18): the text size chosen with
// A− A+ (kept on this device), the phone's voice for Read to me, and when a large font or 200%
// zoom should open the reading view straight away.

/** Five steps; the middle-low one (1) is where the reading view starts. */
export const SIZES = [0, 1, 2, 3, 4] as const;
export const SIZE_KEY = 'rfa-build-text-size';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadSize(store: Store | null): number {
  const n = Number(store?.getItem(SIZE_KEY) ?? 1);
  return Number.isInteger(n) && n >= 0 && n < SIZES.length ? n : 1;
}

export function saveSize(store: Store | null, n: number) {
  try {
    store?.setItem(SIZE_KEY, String(n));
  } catch {
    // Storage full or blocked: the size lasts for this visit.
  }
}

/** A voice that speaks the issue's language ("zu" matches "zu-ZA"), local voices first. */
export function voiceFor(
  voices: Pick<SpeechSynthesisVoice, 'lang' | 'localService'>[],
  lang: string
): SpeechSynthesisVoice | null {
  const want = lang.toLowerCase();
  const match = voices.filter((v) => {
    const l = v.lang.toLowerCase().replace('_', '-');
    return l === want || l.startsWith(`${want}-`);
  });
  const best = match.find((v) => v.localService) ?? match[0];
  return (best as SpeechSynthesisVoice | undefined) ?? null;
}

/**
 * A large font (the phone's text at 150% or more) or a 200% zoom: the pages' small print would
 * be too small, so the reading view opens first (hand-off §3c).
 */
export function wantsBigText(rootFontPx: number, outerWidth: number, innerWidth: number): boolean {
  if (rootFontPx >= 24) return true;
  return outerWidth > 0 && innerWidth > 0 && outerWidth / innerWidth >= 1.9;
}
