// The register ask's words (AP-a2c), added to the labels of each registration-only area's page
// (access/register-ask.ts, components/RegisterAsk.svelte). Built at build time with the page.
import { m } from '../i18n';
import { featureOn } from '../site';
import { SWITCH_LABEL } from './register-ask';

export const registerAskLabels = (): Record<string, string> => ({
  [SWITCH_LABEL]: featureOn('access_tiers') ? 'on' : 'off',
  register_ask_title: m.register_ask_title(),
  register_ask_text: m.register_ask_text(),
  try_gate_learner_title: m.try_gate_learner_title(),
  try_gate_learner_text: m.try_gate_learner_text(),
  try_gate_signin: m.try_gate_signin(),
  try_gate_adult_title: m.try_gate_adult_title(),
  try_gate_adult_text: m.try_gate_adult_text(),
  try_gate_register: m.try_gate_register()
});
