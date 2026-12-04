// Starts the competitions panel on /competitions/ (loaded on demand, like the account panel).
import { mount } from 'svelte';
import Competitions from '../components/Competitions.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  worlds: { id: string; name: string }[],
  seasons: { id: string; name: string }[],
  language: string,
  switches: { sponsors: boolean; prizes: boolean } = { sponsors: false, prizes: false }
): void {
  target.replaceChildren();
  mount(Competitions, { target, props: { labels, worlds, seasons, language, switches } });
}
