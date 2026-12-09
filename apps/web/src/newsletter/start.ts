// Starts the newsletter sign-up on /newsletter/ (loaded on demand).
import { mount } from 'svelte';
import NewsletterSubscribe from '../components/NewsletterSubscribe.svelte';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  language: string,
  languages: { code: string; native: string }[]
): void {
  target.replaceChildren();
  mount(NewsletterSubscribe, { target, props: { labels, language, languages } });
}
