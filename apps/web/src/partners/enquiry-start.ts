// Starts the "Talk to us" form on /for-foundations/ (loaded on demand).
import { mount } from 'svelte';
import PartnerEnquiry from '../components/PartnerEnquiry.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(PartnerEnquiry, { target, props: { labels } });
}
