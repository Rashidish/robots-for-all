// Who the platform reaches (impact reporting spec §4.1, §5): the choices on every form, in one
// place so every form uses the same words. Gender: female or male only, required, never shown with
// a name. Age: a band, never a birth date.
// The order the spec names them (impact reporting §5.2): Male and Female, on every form.
export const GENDERS = ['male', 'female'] as const;
export type Gender = (typeof GENDERS)[number];

export const CHILD_AGE_BANDS = ['5-6', '7-9', '10-12', '13-15', '16-17'] as const;
export const ADULT_AGE_BANDS = ['18-24', '25-34', '35-49', '50+'] as const;

/** South Africa's nine provinces (one list for every form). */
export { PROVINCES } from './classes';

export const AREAS = ['urban', 'township', 'rural', 'farm'] as const;
export type Area = (typeof AREAS)[number];

export const isGender = (v: unknown): v is Gender => v === 'female' || v === 'male';

const BAND_WORD: Record<string, string> = {
  '5-6': 'five',
  '7-9': 'seven',
  '10-12': 'ten',
  '13-15': 'thirteen',
  '16-17': 'sixteen',
  '18-24': 'eighteen',
  '25-34': 'twentyfive',
  '35-49': 'thirtyfive',
  '50+': 'fifty'
};

/** The words key for an age band (keys have no digits): "13-15" → "who_age_thirteen". */
export const ageBandKey = (band: string): string => `who_age_${BAND_WORD[band] ?? 'unknown'}`;
