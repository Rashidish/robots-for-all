// Starts Junior on /junior/code/ (loaded as a module script, like the code editor).
import { mount } from 'svelte';
import Junior from '../components/Junior.svelte';
import type { PageVoice } from '../voice/clip-speaker';
import type { Mission } from '../../../../packages/sim/src/junior';
import type { PageGuide } from '../../../../packages/ui/src/guide';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  missions: Mission[],
  language: string,
  voice?: PageVoice,
  guide: PageGuide | null = null
): void {
  target.replaceChildren();
  mount(Junior, {
    target,
    props: { labels, missions, language, guide, ...(voice ? { voice } : {}) }
  });
}
