// The micro:bit pictures a learner can give an AI Lab group (AI Lab §4): friendly ones only,
// each with its name in content/i18n (ai_pic_<name>), so a screen reader can say it.
import type { IconName } from '../../../../packages/blocks/src/icons';

export const AI_PICTURES = [
  'HEART',
  'HAPPY',
  'SAD',
  'ASLEEP',
  'SURPRISED',
  'YES',
  'NO',
  'ARROW_N',
  'ARROW_E',
  'SQUARE',
  'DIAMOND',
  'TRIANGLE',
  'TARGET',
  'HOUSE',
  'DUCK',
  'RABBIT'
] as const satisfies readonly IconName[];

export type AiPicture = (typeof AI_PICTURES)[number];

/** The message key that names a picture, e.g. ai_pic_arrow_n. */
export const pictureKey = (p: string): string => `ai_pic_${p.toLowerCase()}`;
