// Starts the judge app on /competitions/judge/ (loaded on demand).
import { mount } from 'svelte';
import JudgeApp from '../components/JudgeApp.svelte';

export function start(target: HTMLElement, labels: Record<string, string>, gate?: string): void {
  target.replaceChildren();
  mount(JudgeApp, { target, props: { labels, gate } });
}
