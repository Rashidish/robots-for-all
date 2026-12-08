// Starts the order page on /store/order/ (loaded on demand).
import { mount } from 'svelte';
import Order from '../components/Order.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, language: string): void {
  target.replaceChildren();
  mount(Order, { target, props: { labels, language } });
}
