// Starts a project's documents on /competitions/documents/ (event builder EV-89, EV-SF-c2): only
// its own component, so the page downloads as little as possible.
import { mount } from 'svelte';
import ProjectDocuments from '../components/ProjectDocuments.svelte';

export function start(target: HTMLElement, labels: Record<string, string>): void {
  target.replaceChildren();
  mount(ProjectDocuments, { target, props: { labels } });
}
