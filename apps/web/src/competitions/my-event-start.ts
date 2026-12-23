// Starts My event on /competitions/my-event/ (event builder EV-80): only its own component, so the
// page downloads as little as possible.
import { mount } from 'svelte';
import MyEvent from '../components/MyEvent.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(MyEvent, { target, props: { labels } });
}
