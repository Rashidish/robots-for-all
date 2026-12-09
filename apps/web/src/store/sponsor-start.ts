// Starts the sponsor-a-kit page on /sponsor/kits/ (loaded on demand).
import { mount } from 'svelte';
import SponsorKits from '../components/SponsorKits.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, language: string): void {
  target.replaceChildren();
  mount(SponsorKits, { target, props: { labels, language } });
}
