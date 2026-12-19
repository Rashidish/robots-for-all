// The words for each AI Unplugged activity (AI-22), looked up by i18n key so the pages stay free
// of hard-coded text.
import { m } from '../i18n';
import type { UnpluggedId } from './unplugged';

const words = m as unknown as Record<string, ((i?: Record<string, string>) => string) | undefined>;

/** The words for one i18n key; the key itself if it is missing (the build's i18n check catches it). */
export function word(key: string, inputs?: Record<string, string>): string {
  return words[key]?.(inputs) ?? key;
}

const SHORT: Record<UnpluggedId, string> = {
  'paper-brain': 'brain',
  'decision-tree': 'tree',
  'is-it-ai': 'isai',
  'train-partner': 'partner'
};

export function unpluggedWords(id: UnpluggedId): { title: string; about: string } {
  return {
    title: word(`ai_unplug_${SHORT[id]}_title`),
    about: word(`ai_unplug_${SHORT[id]}_about`)
  };
}
