// Starts the observation recorder on /code/junior/teacher/ (loaded on demand, like the account panel).
import { mount } from 'svelte';
import JuniorObservations from '../components/JuniorObservations.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, codes: string[]): void {
  target.replaceChildren();
  mount(JuniorObservations, { target, props: { labels, codes } });
}
