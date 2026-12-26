// Starts Session recordings on /live/recordings/ (loaded after the page; LS-REC4b1).
import { mount } from 'svelte';
import LiveRecordings from '../components/LiveRecordings.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(LiveRecordings, { target, props: { labels } });
}
