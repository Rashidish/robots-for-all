// Starts an event's round on /competitions/series/ (event builder EV-90, EV-SF-d1): only its own
// component, so the page downloads as little as possible.
import { mount } from 'svelte';
import SeriesRound from '../components/SeriesRound.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(SeriesRound, { target, props: { labels } });
}
