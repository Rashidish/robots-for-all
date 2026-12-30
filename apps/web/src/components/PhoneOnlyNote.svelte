<script lang="ts">
  // Signed out, work stays on this phone (AP-a2c3; owner, 2026-12-30): one line under My programs
  // and My circuits, with a way to register to keep it. Shows nothing once someone is registered
  // here. Nothing is sent: the check reads the phone only (access/kept-here.ts).
  import { onMount } from 'svelte';
  import { nobodyHere } from '../access/kept-here';

  interface Props {
    /** "Signed out, your work stays on this phone only." */
    text: string;
    /** "Register free to keep it" */
    link: string;
    href?: string;
  }
  let { text, link, href = '/account/' }: Props = $props();
  let show = $state(false);
  onMount(async () => {
    show = await nobodyHere();
  });
</script>

{#if show}
  <p class="phone-only" data-testid="phone-only">
    {text} <a {href}>{link}</a>
  </p>
{/if}

<style>
  .phone-only {
    margin-block: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-inline-start: 4px solid var(--color-accent);
    background: var(--color-surface);
  }
</style>
