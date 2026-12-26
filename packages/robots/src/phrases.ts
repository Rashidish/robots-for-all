// The robot's fixed phrases (voice use case 7, docs/specs/voice.md VO-S): a program says one with
// the "say" block, by number, so the words stay translatable and a reviewed recording of each can
// be added later (content/voice/phrases) without changing programs. The on-screen robot speaks
// them; the real robot has no voice yet.
export const ROBOT_PHRASES = [
  'hello',
  'here_i_go',
  'too_close',
  'watch_out',
  'i_see_a_line',
  'turning',
  'oops',
  'done'
] as const;
export type RobotPhrase = (typeof ROBOT_PHRASES)[number];

/** The translation key of a phrase's words: block_say_<id>. */
export const phraseKey = (id: RobotPhrase) => `block_say_${id}`;

/** The phrase a "say" call names, or null for a number outside the list. */
export const phraseAt = (n: number): RobotPhrase | null =>
  Number.isInteger(n) ? (ROBOT_PHRASES[n] ?? null) : null;
