// Starts the observation recorder on /code/junior/teacher/ (loaded on demand, like the account panel).
import { mount } from 'svelte';
import JuniorObservations from '../components/JuniorObservations.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, codes: string[]): void {
  target.replaceChildren();
  mount(JuniorObservations, { target, props: { labels, codes } });
}

/** Starts the Junior picture check recorder (impact reporting IR-5b). */
export async function startChecks(
  target: HTMLElement,
  labels: Record<string, string>,
  lessons: { id: string; title: string; total: number }[]
): Promise<void> {
  const { default: JuniorChecks } = await import('../components/JuniorChecks.svelte');
  target.replaceChildren();
  mount(JuniorChecks, { target, props: { labels, lessons } });
}
