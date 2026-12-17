// Starts a learner's live help session view on /live/ (loaded after the page; LS-3b).
import { mount } from 'svelte';
import LiveSession from '../components/LiveSession.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  const id = new URLSearchParams(location.search).get('s');
  const sessionId = id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
  target.replaceChildren();
  mount(LiveSession, { target, props: { labels, sessionId } });
}
