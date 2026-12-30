<script lang="ts">
  // Junior picture guide (guides spec GD-6, GD-c5): no words on screen. A pointing finger and a
  // ring show each control in turn; a big arrow goes on; dots show how far. The step's sentence
  // is read out by Junior's own voice (when the speaker is on) and given to screen readers, so a
  // grown-up or a screen reader still has the words. Opened by the pointing-hand button; never
  // starts by itself. Steps whose control isn't on screen for this mission are skipped.
  import type { JuniorPageGuide } from '../junior/guide';

  interface Props {
    guide: JuniorPageGuide;
    /** Where the controls are (Junior's root). */
    root: HTMLElement | undefined;
    /** Says the step's sentence (Junior's voice and its live region). */
    onsay: (text: string) => void;
    nextLabel: string;
    /**
     * Bona's picture, standing by the pointing finger (JT-9, JT-d): passed by the Junior tab only,
     * so the lab's guide never loads her chunk.
     */
    bona?: string;
  }
  let { guide, root, onsay, nextLabel, bona }: Props = $props();

  let step = $state<number | null>(null);
  let finger = $state<HTMLElement>();
  let ring = $state<HTMLElement>();

  const target = (i: number): HTMLElement | null =>
    root?.querySelector<HTMLElement>(`[data-guide="${guide.steps[i]?.control ?? ''}"]`) ?? null;

  /** The next step from `from` whose control is on screen, or null when there is none. */
  function nextShown(from: number): number | null {
    for (let i = from; i < guide.steps.length; i++) if (target(i)) return i;
    return null;
  }

  let shown = $state<boolean[]>([]);

  function go(i: number | null) {
    shown = guide.steps.map((_, j) => target(j) !== null);
    step = i;
    if (i === null) return;
    target(i)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    onsay(guide.steps[i]?.say ?? '');
  }

  // Place the finger under the control and the ring round it (set through the DOM, not a style
  // attribute: the site's CSP allows no inline styles).
  function place() {
    if (step === null || !finger || !ring) return;
    const el = target(step);
    if (!el) return;
    const r = el.getBoundingClientRect();
    ring.style.left = `${r.left - 6}px`;
    ring.style.top = `${r.top - 6}px`;
    ring.style.width = `${r.width + 12}px`;
    ring.style.height = `${r.height + 12}px`;
    const below = r.bottom + 64 < window.innerHeight;
    finger.style.left = `${r.left + r.width / 2 - 24}px`;
    finger.style.top = below ? `${r.bottom + 4}px` : `${Math.max(0, r.top - 52)}px`;
    finger.classList.toggle('up', below);
    finger.classList.toggle('left', r.left + r.width / 2 > window.innerWidth / 2);
  }

  $effect(() => {
    if (step === null) return;
    place();
    const again = () => place();
    window.addEventListener('scroll', again, true);
    window.addEventListener('resize', again);
    const timer = window.setInterval(again, 250);
    return () => {
      window.removeEventListener('scroll', again, true);
      window.removeEventListener('resize', again);
      window.clearInterval(timer);
    };
  });

  function key(event: KeyboardEvent) {
    if (event.key === 'Escape' && step !== null) step = null;
  }
</script>

<svelte:window onkeydown={key} />

<button
  type="button"
  class="open"
  aria-label={guide.title}
  aria-expanded={step !== null}
  onclick={() => go(step === null ? nextShown(0) : null)}
  data-testid="junior-guide-open"
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon -->
  {@html guide.icons.point}
</button>

{#if step !== null}
  <div class="ring" bind:this={ring} aria-hidden="true" data-testid="junior-guide-ring"></div>
  <div class="finger" bind:this={finger} aria-hidden="true" data-testid="junior-guide-finger">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon -->
    {@html guide.icons.point}
    {#if bona}
      <span class="guide-bona char-ent seen" data-testid="junior-guide-bona">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own art file, without words -->
        {@html bona}
      </span>
    {/if}
  </div>
  <div class="bar" role="group" aria-label={guide.title} data-testid="junior-guide">
    <span class="dots" aria-hidden="true">
      {#each guide.steps.map((_, i) => i) as i (i)}
        {#if shown[i]}
          <span class="dot" class:on={i <= (step ?? 0)}></span>
        {/if}
      {/each}
    </span>
    <span class="visually-hidden" aria-live="polite">{guide.steps[step]?.say}</span>
    <button
      type="button"
      class="next"
      aria-label={nextLabel}
      onclick={() => go(nextShown((step ?? 0) + 1))}
      data-testid="junior-guide-next"
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon -->
      {@html guide.icons.next}
    </button>
  </div>
{/if}

<style>
  .open,
  .next {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3.5rem;
    height: 3.5rem;
    border: 2px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .open :global(svg),
  .next :global(svg) {
    width: 2rem;
    height: 2rem;
  }

  .ring {
    position: fixed;
    z-index: 40;
    border: 4px solid var(--color-accent);
    border-radius: var(--radius-card);
    pointer-events: none;
  }

  .finger {
    position: fixed;
    z-index: 41;
    width: 3rem;
    height: 3rem;
    color: var(--color-accent);
    pointer-events: none;
    animation: tap 1s ease-in-out infinite alternate;
  }

  .finger > :global(svg) {
    width: 100%;
    height: 100%;
    transform: rotate(180deg);
  }

  .finger:global(.up) > :global(svg) {
    transform: none;
  }

  /* Bona beside the finger, on the side with more room (JT-d). */
  .guide-bona {
    position: absolute;
    top: 0.5rem;
    left: 100%;
    width: 3rem;
    height: 2rem;
  }

  .finger:global(.left) .guide-bona {
    right: 100%;
    left: auto;
  }

  .guide-bona :global(svg) {
    width: 100%;
    height: 100%;
  }

  .bar {
    position: fixed;
    z-index: 42;
    right: var(--space-3);
    bottom: calc(var(--space-3) + 4.5rem);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-surface);
  }

  .dots {
    display: flex;
    gap: 0.3rem;
  }

  .dot {
    width: 0.75rem;
    height: 0.75rem;
    border: 2px solid var(--color-accent);
    border-radius: 50%;
  }

  .dot.on {
    background: var(--color-accent);
  }

  @keyframes tap {
    to {
      translate: 0 -0.4rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .finger {
      animation: none;
    }
  }
</style>
