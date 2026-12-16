// Configuration → Video hand-ins (submissions §3.3, SUB-6c): reading the form and the weekly
// monitoring for the back-office screen. The database checks the owner role, the reason and every
// setting (migration 0233); these only shape what the page sends and shows.

export const SETTINGS = ['enabled', 'force_sound_off', 'hide_existing', 'label_test'] as const;
export type Setting = (typeof SETTINGS)[number];

export interface VideoOverview {
  switch_on: boolean;
  settings: Record<Setting, boolean> & { updated_at: string };
  organisations: {
    organisation_id: string;
    name: string;
    enabled: boolean;
    force_sound_off: boolean;
  }[];
  weeks: {
    week: string;
    clips: number;
    bytes: number;
    with_sound: number;
    face_override: number;
    tests: number;
  }[];
}

/** The settings that changed on the form (unticked boxes are false), for video_settings_update. */
export function settingsChanges(
  form: { get(name: string): unknown },
  now: Record<Setting, boolean>
): Partial<Record<Setting, boolean>> {
  const out: Partial<Record<Setting, boolean>> = {};
  for (const k of SETTINGS) {
    const v = form.get(k) === 'on';
    if (v !== now[k]) out[k] = v;
  }
  return out;
}

/** Storage cost in rand for a month at R2's price (US$0.015 per GB-month) and a rand rate. */
export function storageRand(bytes: number, randPerDollar = 18): number {
  return Math.round((bytes / 1e9) * 0.015 * randPerDollar * 100) / 100;
}

/** "1.5 MB" style. */
export function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
}

/** Plain words for the settings, as the page shows them. */
export const SETTING_WORDS: Record<Setting, string> = {
  enabled: 'Video hand-ins are on (behind the legal switch)',
  force_sound_off: 'Sound is off for every clip',
  hide_existing: 'Hide existing videos from learners (teachers and moderators still see them)',
  label_test: 'Label new clips "test" (before launch)'
};
