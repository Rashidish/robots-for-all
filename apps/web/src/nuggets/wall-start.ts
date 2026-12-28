// Starts the learner's wall of fame on /nuggets/wall/ (nuggets NG-e2b), loaded on demand.
import { mount } from 'svelte';
import NuggetsWall from '../components/NuggetsWall.svelte';

const target = document.getElementById('nuggets-wall');
if (target) {
  const labels = JSON.parse(target.dataset['labels'] ?? '{}') as Record<string, string>;
  const signInHref = target.dataset['signin'] ?? '/class/';
  target.replaceChildren();
  mount(NuggetsWall, { target, props: { labels, signInHref } });
}
