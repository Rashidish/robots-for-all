// Starts the wall of fame on /nuggets/wall/ (NG-e2a; loaded on demand, like the other islands).
import { mount } from 'svelte';
import NuggetsWall from '../components/NuggetsWall.svelte';

export function start(target: HTMLElement, data: Record<string, unknown>): void {
  target.replaceChildren();
  mount(NuggetsWall, { target, props: data as never });
}
