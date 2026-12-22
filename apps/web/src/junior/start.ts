// Starts Junior on /junior/code/ (loaded as a module script, like the code editor).
import { mount } from 'svelte';
import Junior from '../components/Junior.svelte';
import type { PageVoice } from '../voice/clip-speaker';
import type { Mission } from '../../../../packages/sim/src/junior';
import type { JuniorPageGuide } from './guide';
import type { JuniorGateSetup } from '../access/junior-gate';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  missions: Mission[],
  language: string,
  voice?: PageVoice,
  guide: JuniorPageGuide | null = null,
  tryGate: JuniorGateSetup | null = null
): void {
  target.replaceChildren();
  mount(Junior, {
    target,
    props: { labels, missions, language, guide, tryGate, ...(voice ? { voice } : {}) }
  });
}
