// Registration-only areas (access and profile AP-3, AP-a2c1) ask to register in the same words as
// Register free to keep going (AP-4): these keys, shared by RegisterWays.svelte and TryGate.astro.

/** The words every registration-only area shows signed out, besides its own reason. */
export const REGISTER_KEYS = [
  'register_only_title',
  'try_gate_learner_title',
  'try_gate_learner_text',
  'try_gate_signin',
  'try_gate_adult_title',
  'try_gate_adult_text',
  'try_gate_register'
] as const;

/** The register words from the site's messages, for a component's labels. */
export function registerLabels(messages: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of REGISTER_KEYS) {
    const message = messages[key];
    if (typeof message === 'function') out[key] = String((message as () => string)());
  }
  return out;
}
