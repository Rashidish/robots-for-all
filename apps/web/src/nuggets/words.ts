// The names of the Nugget bands in the page's language (NG-1).
import { m } from '../i18n';
import type { Band } from './schema';

export function bandName(band: Band): string {
  const names: Record<Band, () => string> = {
    '3-4': m.nuggets_band_three_four,
    '5-6': m.nuggets_band_five_six,
    '7-9': m.nuggets_band_seven_nine,
    advanced: m.nuggets_band_advanced,
    adults: m.nuggets_band_adults,
    teachers: m.nuggets_band_teachers
  };
  return names[band]();
}

/** Adults and teachers see done ticks; children's bands see stars (NG-3). */
export const usesTicks = (band: Band): boolean => band === 'adults' || band === 'teachers';
