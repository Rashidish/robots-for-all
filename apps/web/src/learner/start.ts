// Starts the learner islands (loaded on demand): sign-in on /class/, the learner's page on /me/.
import { mount } from 'svelte';
import LearnerSignIn from '../components/LearnerSignIn.svelte';
import Me, { type LearnerHome } from '../components/Me.svelte';

export function start(
  target: HTMLElement,
  which: 'signin' | 'me',
  labels: Record<string, string>,
  formal = false,
  home: LearnerHome | null = null,
  namesOff = false
) {
  target.replaceChildren();
  if (which === 'signin') mount(LearnerSignIn, { target, props: { labels, namesOff } });
  else mount(Me, { target, props: { labels, formal, home } });
}
