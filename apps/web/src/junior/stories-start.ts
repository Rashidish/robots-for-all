// Starts Junior stories on /junior/stories/ (loaded as a module script, like Junior).
import { mount } from 'svelte';
import Stories from '../components/Stories.svelte';
import type { Character, Prop, Scene } from './story-looks';
import type { PageVoice } from '../voice/clip-speaker';
import type { JuniorGateSetup } from '../access/junior-gate';
import type { RetellStory } from '../../../../packages/sim/src/stories';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  scenes: Scene[],
  characters: Character[],
  stories: RetellStory[],
  props: Prop[],
  language: string,
  voice?: PageVoice,
  tryGate: JuniorGateSetup | null = null,
  recordOn = true
): void {
  target.replaceChildren();
  mount(Stories, {
    target,
    props: {
      labels,
      scenes,
      characters,
      stories,
      props,
      language,
      tryGate,
      recordOn,
      ...(voice ? { voice } : {})
    }
  });
}
