// Starts the checkout page on /store/checkout/ (loaded on demand).
import { mount } from 'svelte';
import Checkout from '../components/Checkout.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, language: string): void {
  target.replaceChildren();
  mount(Checkout, { target, props: { labels, language } });
}
