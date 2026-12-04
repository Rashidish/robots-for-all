// Starts the event day page on /competitions/event/ and the big screen on /competitions/screen/
// (loaded on demand).
import { mount } from 'svelte';
import BigScreen from '../components/BigScreen.svelte';
import EventDay from '../components/EventDay.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  page: 'event' | 'screen'
): void {
  target.replaceChildren();
  if (page === 'event') mount(EventDay, { target, props: { labels } });
  else mount(BigScreen, { target, props: { labels } });
}
