// Event builder EV-26: an outside organisation's branding on its events (owner decision
// 2026-12-06; CLAUDE.md §10 exception). The database keeps the pack (migration 0110) and has the
// final say; these helpers show it, check a colour as the database will, and read a logo file.
import { keep, kept } from './eventday';

export const BRANDING_STORE = 'rfa-event-brand-v1';
export const LOGO_MAX_BYTES = 30_000;

export type BrandPlace = 'event_page' | 'big_screen' | 'badges' | 'sheets' | 'certificates';

export interface Branding {
  on: BrandPlace[];
  runs_on: boolean;
  organiser: string | null;
  organiser_logo: string | null;
  outside_name: string | null;
  outside_logo: string | null;
  colour: string | null;
  can_edit: boolean;
}

/** Does the pack show here? */
export const shows = (b: Branding | null, place: BrandPlace): b is Branding =>
  b !== null && b.on.includes(place);

const channel = (hex: string, i: number) => {
  const c = Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Contrast of a #rrggbb colour against white (WCAG 2.2), or 0 for anything else. */
export function contrastOnWhite(colour: string): number {
  const hex = colour.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(hex)) return 0;
  const lum = 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  return 1.05 / (lum + 0.05);
}

/** Readable on white at AA (4.5:1), as public.readable_on_white. */
export const readableOnWhite = (colour: string) => contrastOnWhite(colour) >= 4.5;

/** Why a logo file can't be used, or null when it can: PNG or SVG, at most 30 KB. */
export function logoProblem(file: { type: string; size: number }): 'type' | 'size' | null {
  if (file.type !== 'image/png' && file.type !== 'image/svg+xml') return 'type';
  if (file.size > LOGO_MAX_BYTES) return 'size';
  return null;
}

/** A logo file as the data URL the database keeps. */
export async function logoUrl(file: Blob & { type: string }): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:${file.type};base64,${btoa(bin)}`;
}

type Store = Parameters<typeof keep>[0];

/**
 * The event's pack, kept on the phone so a dropped connection keeps the branding; null when the
 * template has none (or it can't be read and none was kept).
 */
export async function loadBranding(
  ask: () => Promise<Branding | null>,
  store: Store,
  id: string
): Promise<Branding | null> {
  try {
    const b = await ask();
    keep(store, BRANDING_STORE, id, b);
    return b;
  } catch {
    return kept<Branding | null>(store, BRANDING_STORE, id)?.value ?? null;
  }
}
