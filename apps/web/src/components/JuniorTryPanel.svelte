<script lang="ts">
  // The Junior picture gate inside a Junior tool (access and profile AP-4, AP-a2b2): in place of a
  // mission or story past the tries, while nobody is registered on this phone, a big picture asks
  // the child to fetch a grown-up, with Say it again. The tool says the words in its own voice.
  // The grown-up's ways in sit in the frame's held For grown-ups corner (gate-start addGrownWays).
  // Its two icons are copied from the Junior frame, so the page carries them once.
  import { onMount } from 'svelte';
  import type { JuniorGateSetup } from '../access/junior-gate';

  interface Props {
    setup: JuniorGateSetup;
    onsay: (words: string) => void;
  }
  const { setup, onsay }: Props = $props();
  let picture: HTMLElement | undefined = $state();
  let sayIcon: HTMLElement | undefined = $state();
  const copy = (from: string, to: HTMLElement | undefined, size: number) => {
    const svg = document.querySelector(`[data-junior-frame] ${from} svg`)?.cloneNode(true);
    if (!(svg instanceof SVGElement) || !to) return;
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    to.replaceChildren(svg);
  };
  onMount(() => {
    copy('[data-gate]', picture, 112);
    copy('[data-say-again]', sayIcon, 32);
  });
</script>

<section class="junior-try" aria-labelledby="junior-try-title" data-testid="junior-try-panel">
  <div class="picture" aria-hidden="true" bind:this={picture}></div>
  <h2 id="junior-try-title">{setup.words.title}</h2>
  <button
    class="say"
    type="button"
    data-testid="junior-try-say"
    onclick={() => onsay(setup.words.say)}
  >
    <i aria-hidden="true" bind:this={sayIcon}></i>
    <span>{setup.words.again}</span>
  </button>
  <p class="grown">{setup.words.grownups}</p>
</section>

<style>
  .junior-try,
  .say {
    border: 4px solid var(--color-accent);
    border-radius: var(--radius-card);
    background: var(--color-surface);
  }
  .junior-try {
    padding: var(--space-4);
    text-align: center;
  }
  .picture,
  .say {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-accent);
  }
  .say {
    min-height: 4.5rem;
    padding: var(--space-1) var(--space-4);
    font: inherit;
    font-weight: 600;
  }
  .say span {
    color: var(--color-text);
  }
  .grown {
    font-size: var(--text-sm);
  }
</style>
