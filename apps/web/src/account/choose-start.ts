// Starts the keep-or-delete link page on /choose/ (foundations FO-45d; loaded on demand).
import { mount } from 'svelte';
import Choose from '../components/Choose.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(Choose, { target, props: { labels } });
}
