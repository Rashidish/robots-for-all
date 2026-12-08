// Starts the printable quote on /store/quote/ (loaded on demand).
import { mount } from 'svelte';
import Quote from '../components/Quote.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, language: string): void {
  target.replaceChildren();
  mount(Quote, { target, props: { labels, language } });
}
