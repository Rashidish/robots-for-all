// Starts My event on /competitions/my-event/ (event builder EV-80): only its own component, so the
// page downloads as little as possible.
import { mount } from 'svelte';
import MyEvent from '../components/MyEvent.svelte';
import type { EventVoice } from './read-aloud';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  voice: EventVoice | null = null
): void {
  target.replaceChildren();
  mount(MyEvent, { target, props: { labels, voice } });
}
