// Starts the Follow page on /competitions/follow/ (event builder EV-71): only its own component,
// so following an event downloads as little as possible.
import { mount } from 'svelte';
import FollowEvent from '../components/FollowEvent.svelte';
import type { EventVoice } from './read-aloud';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  voice: EventVoice | null = null
): void {
  target.replaceChildren();
  mount(FollowEvent, { target, props: { labels, voice } });
}
