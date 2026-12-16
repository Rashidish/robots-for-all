// Starts Junior on /code/junior/ (loaded as a module script, like the code editor).
import { mount } from 'svelte';
import Junior from '../components/Junior.svelte';
import type { PageVoice } from '../voice/clip-speaker';
import type { Mission } from '../../../../packages/sim/src/junior';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  missions: Mission[],
  language: string,
  voice?: PageVoice
): void {
  target.replaceChildren();
  mount(Junior, { target, props: { labels, missions, language, ...(voice ? { voice } : {}) } });
}
