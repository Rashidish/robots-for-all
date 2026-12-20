// AI Unplugged (docs/specs/ai-lab.md AI-22): four printable card activities for schools without
// devices. Every word is an i18n key (content/i18n); the picture cards carry no words, only a
// number. Printed copies are counted anonymously in paper use (print kind ai_unplugged).

export const UNPLUGGED_IDS = ['paper-brain', 'decision-tree', 'is-it-ai', 'train-partner'] as const;
export type UnpluggedId = (typeof UNPLUGGED_IDS)[number];

/** A creature on a "train your partner" picture card. */
export interface Creature {
  /** Printed on the card, so the teacher's key can name it. */
  n: number;
  body: 'round' | 'tall';
  pattern: 'spots' | 'stripes' | 'plain';
  legs: 2 | 4;
  ears: 'round' | 'pointy';
}

/** Twelve creatures, mixed so that no one feature gives every rule away. */
export const CREATURES: readonly Creature[] = [
  { n: 1, body: 'round', pattern: 'spots', legs: 4, ears: 'pointy' },
  { n: 2, body: 'tall', pattern: 'stripes', legs: 2, ears: 'round' },
  { n: 3, body: 'round', pattern: 'plain', legs: 2, ears: 'pointy' },
  { n: 4, body: 'tall', pattern: 'spots', legs: 2, ears: 'round' },
  { n: 5, body: 'round', pattern: 'stripes', legs: 4, ears: 'round' },
  { n: 6, body: 'tall', pattern: 'plain', legs: 4, ears: 'pointy' },
  { n: 7, body: 'tall', pattern: 'spots', legs: 4, ears: 'pointy' },
  { n: 8, body: 'round', pattern: 'plain', legs: 4, ears: 'round' },
  { n: 9, body: 'round', pattern: 'spots', legs: 2, ears: 'round' },
  { n: 10, body: 'tall', pattern: 'stripes', legs: 4, ears: 'pointy' },
  { n: 11, body: 'round', pattern: 'stripes', legs: 2, ears: 'pointy' },
  { n: 12, body: 'tall', pattern: 'plain', legs: 2, ears: 'round' }
];

/** The hidden rules a trainer can choose, easiest first; each names the i18n key that says it. */
export const RULES = [
  { key: 'ai_unplug_partner_rule_spots', fits: (c: Creature) => c.pattern === 'spots' },
  { key: 'ai_unplug_partner_rule_ears', fits: (c: Creature) => c.ears === 'pointy' },
  {
    key: 'ai_unplug_partner_rule_both',
    fits: (c: Creature) => c.legs === 4 && c.body === 'tall'
  }
] as const;

/** The card numbers that fit a rule, for the teacher's key. */
export function fitting(rule: (c: Creature) => boolean): number[] {
  return CREATURES.filter(rule).map((c) => c.n);
}

/** "Is it AI?" cards: each thing, and whether it learns from examples (AI) or follows fixed rules. */
export const IS_IT_AI = [
  { key: 'ai_unplug_isai_calculator', ai: false },
  { key: 'ai_unplug_isai_spam', ai: true },
  { key: 'ai_unplug_isai_switch', ai: false },
  { key: 'ai_unplug_isai_voice', ai: true },
  { key: 'ai_unplug_isai_traffic', ai: false },
  { key: 'ai_unplug_isai_faceunlock', ai: true },
  { key: 'ai_unplug_isai_kettle', ai: false },
  { key: 'ai_unplug_isai_music', ai: true },
  { key: 'ai_unplug_isai_alarm', ai: false },
  { key: 'ai_unplug_isai_translate', ai: true },
  { key: 'ai_unplug_isai_line', ai: false },
  { key: 'ai_unplug_isai_photos', ai: true }
] as const;

/** Paper brain: what the robot can sense, and what it can do. */
export const BRAIN_SENSES = [
  'ai_unplug_brain_wall',
  'ai_unplug_brain_clear',
  'ai_unplug_brain_line_left',
  'ai_unplug_brain_line_right',
  'ai_unplug_brain_dark',
  'ai_unplug_brain_shake'
] as const;
export const BRAIN_ACTIONS = [
  'ai_unplug_brain_go',
  'ai_unplug_brain_stop',
  'ai_unplug_brain_left',
  'ai_unplug_brain_right',
  'ai_unplug_brain_lights',
  'ai_unplug_brain_beep'
] as const;

/** Human decision tree: three yes-or-no questions, and the things passed down the tree. */
export const TREE_QUESTIONS = [
  'ai_unplug_tree_q_wheels',
  'ai_unplug_tree_q_engine',
  'ai_unplug_tree_q_fly'
] as const;
export const TREE_THINGS = [
  'ai_unplug_tree_bicycle',
  'ai_unplug_tree_car',
  'ai_unplug_tree_bird',
  'ai_unplug_tree_aeroplane',
  'ai_unplug_tree_canoe',
  'ai_unplug_tree_boat',
  'ai_unplug_tree_skateboard',
  'ai_unplug_tree_drone'
] as const;

/** Every activity's steps for the teacher (Learn → Build → Test → Experiment → Improve → Share). */
export const STEPS: Record<UnpluggedId, readonly string[]> = {
  'paper-brain': [
    'ai_unplug_brain_step_cut',
    'ai_unplug_brain_step_pair',
    'ai_unplug_brain_step_play',
    'ai_unplug_brain_step_examples',
    'ai_unplug_brain_step_talk'
  ],
  'decision-tree': [
    'ai_unplug_tree_step_stand',
    'ai_unplug_tree_step_pass',
    'ai_unplug_tree_step_new',
    'ai_unplug_tree_step_talk'
  ],
  'is-it-ai': [
    'ai_unplug_isai_step_sort',
    'ai_unplug_isai_step_explain',
    'ai_unplug_isai_step_check',
    'ai_unplug_isai_step_talk'
  ],
  'train-partner': [
    'ai_unplug_partner_step_rule',
    'ai_unplug_partner_step_train',
    'ai_unplug_partner_step_test',
    'ai_unplug_partner_step_swap',
    'ai_unplug_partner_step_talk'
  ]
};

/** A4 sheets in one copy of each activity: the cards, then the teacher's page. */
export const SHEETS: Record<UnpluggedId, number> = {
  'paper-brain': 2,
  'decision-tree': 2,
  'is-it-ai': 2,
  'train-partner': 2
};

export function isUnplugged(id: string): id is UnpluggedId {
  return (UNPLUGGED_IDS as readonly string[]).includes(id);
}
