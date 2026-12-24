// Starts the Be a 2027 pilot form on /pilot/ (loaded on demand).
import { mount } from 'svelte';
import PilotInterest from '../components/PilotInterest.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(PilotInterest, { target, props: { labels } });
}
