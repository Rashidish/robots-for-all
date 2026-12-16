// Starts the coach studio on /live/studio/ (loaded after the page; LS-4b1).
import { mount } from 'svelte';
import LiveStudio from '../components/LiveStudio.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  const id = new URLSearchParams(location.search).get('s');
  const sessionId = id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
  target.replaceChildren();
  mount(LiveStudio, { target, props: { labels, sessionId } });
}
