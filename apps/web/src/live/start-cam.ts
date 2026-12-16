// Starts the phone camera on /live/cam/ (loaded after the page; LS-5b).
import { mount } from 'svelte';
import LiveCam from '../components/LiveCam.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(LiveCam, { target, props: { labels } });
}
