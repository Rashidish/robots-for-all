// Starts Collect mode on /collect/ (loaded after the page, like the account panel).
import { mount } from 'svelte';
import Collect from '../components/Collect.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  lessons: { id: string; title: string; shots: { id: string; label: string }[] }[],
  classParam: string,
  formal = false
): void {
  target.replaceChildren();
  mount(Collect, { target, props: { labels, lessons, classParam, formal } });
}
