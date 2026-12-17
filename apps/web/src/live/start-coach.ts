// Starts Coach with us on /live/coach/ (loaded after the page; LS-7c1).
import { mount } from 'svelte';
import LiveCoach from '../components/LiveCoach.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(LiveCoach, { target, props: { labels } });
}
