// Starts My inventory on /inventory/mine/ (loaded after the page; IN-c1).
import { mount } from 'svelte';
import MyInventory from '../components/MyInventory.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  partNames: Record<string, string>,
  storedOpen = false
): void {
  target.replaceChildren();
  mount(MyInventory, { target, props: { labels, partNames, storedOpen } });
}
