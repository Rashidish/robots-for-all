// Starts the guest team registration on /events/register/ (loaded on demand).
import { mount } from 'svelte';
import GuestRegister from '../components/GuestRegister.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, language: string): void {
  target.replaceChildren();
  mount(GuestRegister, { target, props: { labels, language } });
}
