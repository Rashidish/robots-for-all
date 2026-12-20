// Starts the inventory page on /inventory/ (loaded after the page; IN-a2).
import { mount } from 'svelte';
import Inventory from '../components/Inventory.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  partNames: Record<string, string>,
  prices: Record<string, [number, number]> = {},
  storeOn = false
): void {
  target.replaceChildren();
  mount(Inventory, { target, props: { labels, partNames, prices, storeOn } });
}
