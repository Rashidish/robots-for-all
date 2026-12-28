// Photos per hand-in (modules MOD-g4bj): a school or club may allow fewer photos in a learner's
// own lesson hand-ins than the lesson asks for (1 to 5). The phone then offers no more slots than
// that and asks for no more than that, so a lesson with a tighter school can still be handed in.

export interface PhotosAsked<S> {
  min: number;
  max: number;
  shots: S[];
}

/** The lesson's photos within the limit in use; the guided shots first, as many as fit. */
export function capPhotos<S>(
  photos: PhotosAsked<S> | null,
  limit: number | null
): PhotosAsked<S> | null {
  if (!photos || limit === null || !Number.isFinite(limit)) return photos;
  const cap = Math.min(5, Math.max(1, Math.floor(limit)));
  if (photos.max <= cap) return photos;
  return {
    min: Math.min(photos.min, cap),
    max: cap,
    shots: photos.shots.slice(0, cap)
  };
}

/** The value from my_photo_rules, or null when the answer is not a number from 1 to 5. */
export function photoLimitFrom(body: unknown): number | null {
  const row = Array.isArray(body) ? body[0] : body;
  const n = (row as { max_photos?: unknown } | null | undefined)?.max_photos;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}
