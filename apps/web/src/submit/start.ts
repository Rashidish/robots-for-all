// Starts the hand-in screen (SUB-1b) from a bundled module, like the other islands (CSP).
import { mount } from 'svelte';
import HandIn from '../components/HandIn.svelte';

export function start(target: HTMLElement) {
  const data = JSON.parse(target.dataset['props'] ?? '{}') as Parameters<typeof mount>[1]['props'];
  target.textContent = '';
  mount(HandIn, { target, props: data as never });
}
