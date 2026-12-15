// Starts the competitions panel on /competitions/ (loaded on demand, like the account panel).
import { mount } from 'svelte';
import Competitions from '../components/Competitions.svelte';
import type { EventTemplateChoice } from './event-templates';
import type { RoundChoice } from './rounds';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  worlds: { id: string; name: string }[],
  seasons: { id: string; name: string }[],
  language: string,
  switches: { sponsors: boolean; prizes: boolean; guests?: boolean } = {
    sponsors: false,
    prizes: false
  },
  templates: EventTemplateChoice[] = [],
  challenges: RoundChoice[] = []
): void {
  target.replaceChildren();
  mount(Competitions, {
    target,
    props: { labels, worlds, seasons, language, switches, templates, challenges }
  });
}
