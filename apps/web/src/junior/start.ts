// Starts Junior on /code/junior/ (loaded as a module script, like the code editor).
import { mount } from 'svelte';
import Junior from '../components/Junior.svelte';
import type { Clips } from '../voice/clip-speaker';
import type { Mission } from '../../../../packages/sim/src/junior';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  missions: Mission[],
  language: string,
  voice?: { on: boolean; phrases: (Clips & { ai: boolean }) | null }
): void {
  target.replaceChildren();
  mount(Junior, { target, props: { labels, missions, language, ...(voice ? { voice } : {}) } });
}
