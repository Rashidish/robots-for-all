// Starts Junior stories on /code/junior/stories/ (loaded as a module script, like Junior).
import { mount } from 'svelte';
import Stories from '../components/Stories.svelte';
import type { Character, Prop, Scene } from './story-looks';
import type { RetellStory } from '../../../../packages/sim/src/stories';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  scenes: Scene[],
  characters: Character[],
  stories: RetellStory[],
  props: Prop[],
  language: string
): void {
  target.replaceChildren();
  mount(Stories, { target, props: { labels, scenes, characters, stories, props, language } });
}
