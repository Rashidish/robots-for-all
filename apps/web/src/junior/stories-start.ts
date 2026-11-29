// Starts Junior stories on /code/junior/stories/ (loaded as a module script, like Junior).
import { mount } from 'svelte';
import Stories from '../components/Stories.svelte';
import type { Character, Scene } from './stories';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  scenes: Scene[],
  characters: Character[],
  language: string
): void {
  target.replaceChildren();
  mount(Stories, { target, props: { labels, scenes, characters, language } });
}
