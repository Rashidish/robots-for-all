// Starts the kit store on /store/ (loaded on demand).
import { mount } from 'svelte';
import Store from '../components/Store.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  language: string,
  partNames: Record<string, string>,
  accounts: boolean
): void {
  target.replaceChildren();
  mount(Store, { target, props: { labels, language, partNames, accounts } });
}
