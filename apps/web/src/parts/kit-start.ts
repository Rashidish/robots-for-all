// Starts the class kit on /kit/ (loaded on demand, like the other islands).
import { mount } from 'svelte';
import ClassKit from '../components/ClassKit.svelte';

export function start(target: HTMLElement, data: Record<string, unknown>): void {
  target.replaceChildren();
  mount(ClassKit, { target, props: data as never });
}
