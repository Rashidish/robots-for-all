<script lang="ts" module>
  // Each Help on a page has its own menu id: a page can show one tool more than once (several
  // Try it machines, GD-d3). A counter: $props.id() would add to every page's shared Svelte code.
  let made = 0;
  const nextMenuId = (tool: string) => `guide-menu-${tool}-${(made += 1)}`;
</script>

<script lang="ts">
  // The guide engine on screen (guides spec GD-1, GD-3, GD-4): a Help button, a menu with the
  // first-time tour and How do I…? tasks, and steps that point at a real control (the rest of
  // the tool dimmed) with Back, Next and Skip. The highlighted control stays usable, so a task can
  // finish when the learner has done it. Nothing is sent anywhere; the device remembers only that
  // the tour was seen or skipped. Each step can be read aloud (GD-6, GuideSpeak).
  import { onMount, tick, untrack } from 'svelte';
  import GuideSpeak from './GuideSpeak.svelte';
  import { countGuide, type GuideEvent } from '../guides/counts';
  import type { GuideVoice } from '../guides/read-aloud';
  import {
    backStep,
    type GuideRun,
    nextStep,
    type PageGuide,
    placeBubble,
    skipRun,
    startRun,
    tasksAt,
    tourKey
  } from '../../../../packages/ui/src/guide';

  interface Props {
    /** The tool, e.g. "lab". */
    tool: string;
    guides: PageGuide[];
    /** Words for the buttons (guide_* keys). */
    words: Record<string, string>;
    /** The learner's stage in the tool (GD-7); How do I…? shows tasks up to it. */
    stage?: number;
    /** Start the tour the first time the tool opens on this device (GD-3, switch guides_tour). */
    tour?: boolean;
    /**
     * Wait for the learner's first tap or key in the tool before starting the tour, for a tool
     * that appears late (the simulator loads after the page): a bubble arriving seconds after the
     * page would startle, and would count as the page's slowest paint.
     */
    tourOnTouch?: boolean;
    /** Where the tool's controls are. */
    scope: HTMLElement | undefined;
    /**
     * Where to look for the controls the steps point at, when some sit outside `scope` (the code
     * editor's More sheet, CE-9). `scope` still says where the tour waits for the first tap.
     */
    find?: HTMLElement | undefined;
    /**
     * The ring and the bubble go on the page itself rather than beside the Help button, for a
     * Help button inside a sheet that may close while the guide runs (CE-9).
     */
    toBody?: boolean;
    /** What the tool just reported (e.g. a wire was made), for tasks that end when done. */
    signal?: { kind: string; n: number } | null;
    /** A panel's Show me (GD-5): start this task's walkthrough. */
    ask?: { id: string; n: number } | null;
    /** The tool's printable cheat sheet (GD-9), when it has one. */
    print?: string | null;
    /** Read aloud (GD-6, VO-8): the voice switch and reviewed recordings; null when off. */
    voice?: GuideVoice | null;
    /** Anonymous counts of guides opened, finished and skipped (GD-12, switch guides_counts). */
    counts?: boolean;
  }
  let {
    tool,
    guides,
    words,
    stage = 4,
    tour = true,
    tourOnTouch = false,
    scope,
    find = undefined,
    toBody = false,
    signal = null,
    ask = null,
    print = null,
    voice = null,
    counts = false
  }: Props = $props();
  const t = (key: string) => words[key] ?? key;
  const menuId = nextMenuId(untrack(() => tool));

  const tourGuide = $derived(guides.find((g) => g.kind === 'tour') ?? null);
  const tasks = $derived(tasksAt(guides, stage));

  let menuOpen = $state(false);
  let guide = $state<PageGuide | null>(null);
  // Each shown step's place in the guide's file, so a count names it (GD-12).
  let fileGuide: { id: string; places: number[] } | null = null;
  let run = $state<GuideRun | null>(null);
  let finished = $state(false);
  let ring = $state<{ x: number; y: number; width: number; height: number } | null>(null);
  let place = $state<{ x: number; y: number; maxHeight: number } | null>(null);
  let bubble: HTMLElement | undefined = $state();

  const step = $derived(guide && run && !run.ended ? (guide.steps[run.at] ?? null) : null);

  function remember() {
    try {
      window.localStorage.setItem(tourKey(tool), '1');
    } catch {
      // storage blocked: the tour shows again next time
    }
  }

  /** Counts the guide at the step on screen: no person, no day, only the month (GD-12). */
  /** Puts the scrim, ring and bubble on the page itself (`toBody`), and takes them away after. */
  function onBody(node: HTMLElement, on: boolean) {
    if (on) document.body.append(node);
    return { destroy: () => (on ? node.remove() : undefined) };
  }

  function count(event: GuideEvent) {
    if (!counts || !fileGuide || !guide || !run) return;
    const at = fileGuide.places[Math.min(run.at, fileGuide.places.length - 1)] ?? 0;
    countGuide({ tool, guide: fileGuide.id, step: at + 1, event });
  }

  function begin(g: PageGuide) {
    menuOpen = false;
    finished = false;
    // Steps for controls the tool isn't showing at this stage are left out (GD-7).
    const places = g.steps.flatMap((s, i) =>
      (find ?? scope)?.querySelector(`[data-guide="${s.control}"]`) ? [i] : []
    );
    const here = places.flatMap((i) => g.steps[i] ?? []);
    guide = here.length ? { ...g, steps: here } : g;
    run = startRun(guide.steps.length);
    fileGuide = { id: g.id, places: here.length ? places : g.steps.map((_, i) => i) };
    count('opened');
    if (g.kind === 'tour') remember();
    void show();
  }

  function end() {
    // Closed before the end (Skip, Escape): counted as skipped at the step on screen.
    if (run && !run.ended && !finished) count('skipped');
    guide = null;
    fileGuide = null;
    run = null;
    ring = null;
    place = null;
    finished = false;
  }

  function move(next: GuideRun) {
    if (next.ended === 'skipped') {
      end();
      return;
    }
    run = next;
    if (next.ended === 'done') {
      // A task that waits for the learner (done_when) says well done only once they've done it.
      if (guide?.done_when) {
        run = { ...next, at: next.steps - 1, ended: null };
        return;
      }
      count('completed');
      end();
    } else void show();
  }

  function target(): HTMLElement | null {
    const within = find ?? scope;
    if (!step || !within) return null;
    return within.querySelector<HTMLElement>(`[data-guide="${step.control}"]`);
  }

  /** The event a step sends its control first, so a tool can open the sheet it sits in (CE-9). */
  const REVEAL_EVENT = 'rfa-guide-reveal';

  async function show() {
    await tick();
    const shown = target();
    if (
      shown &&
      !shown.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true, cancelable: true }))
    ) {
      // The tool opened a sheet: wait for it to finish sliding before ringing the control.
      await new Promise((resolve) => setTimeout(resolve, 320));
    }
    const el = target();
    if (el && el.getClientRects().length) {
      // A control too tall to share the screen with the bubble (a whole board): it starts just
      // below the bubble, which sits above it, so the bubble never covers it.
      const room = (bubble?.scrollHeight ?? 160) + 24;
      const box = el.getBoundingClientRect();
      if (box.height + room + 16 > window.innerHeight) {
        window.scrollBy({ top: box.top - room, behavior: 'instant' });
      } else el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    measure();
    bubble?.focus();
  }

  function measure() {
    const view = { width: window.innerWidth, height: window.innerHeight };
    const size = bubble
      ? { width: Math.min(320, view.width - 16), height: bubble.scrollHeight }
      : { width: 320, height: 160 };
    const el = target();
    const box = el?.getBoundingClientRect();
    if (!box || (!box.width && !box.height)) {
      ring = null;
      place = {
        x: Math.max(8, (view.width - size.width) / 2),
        y: Math.max(8, (view.height - size.height) / 2),
        maxHeight: view.height - 16
      };
      return;
    }
    const pad = 4;
    // Only the part of the control on screen is ringed.
    const top = Math.max(box.y - pad, 0);
    const bottom = Math.min(box.y + box.height + pad, view.height);
    ring = {
      x: box.x - pad,
      y: top,
      width: box.width + 2 * pad,
      height: Math.max(bottom - top, 0)
    };
    place = placeBubble(ring, size, view);
  }

  // A task that waits for the learner ends when the tool reports it done (only the signal is
  // watched; the guide's own state is read untracked).
  $effect(() => {
    const s = signal;
    untrack(() => {
      if (!s || !guide?.done_when || s.kind !== guide.done_when || !run || run.ended) return;
      finished = true;
      run = { ...run, at: run.steps - 1, ended: 'done' };
      count('completed');
      ring = null;
      void tick().then(() => {
        measure();
        bubble?.focus();
      });
    });
  });

  // Show me on a panel's hint starts that task (only the request is watched).
  $effect(() => {
    const a = ask;
    untrack(() => {
      const g = a ? tasks.find((x) => x.id === a.id) : undefined;
      if (g) begin(g);
    });
  });

  function keys(event: KeyboardEvent) {
    if (!run) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      end();
    }
  }

  // A tool that appears late starts its tour at the learner's first tap or key in it
  // (tourOnTouch), once its controls are on the page.
  $effect(() => {
    const area = scope;
    if (!tour || !tourOnTouch || !area || !untrack(() => tourGuide)) return;
    try {
      if (window.localStorage.getItem(tourKey(untrack(() => tool))) !== null) return;
    } catch {
      return; // storage blocked: don't start a tour that can't be remembered
    }
    const stop = () => {
      area.removeEventListener('pointerdown', first, true);
      area.removeEventListener('keydown', first, true);
      area.removeEventListener('focusin', first, true);
      window.removeEventListener('blur', intoFrame);
    };
    // A tap inside a frame (the simulator's screen) stays in the frame: the page only sees its
    // own window lose focus to that frame.
    function intoFrame() {
      setTimeout(() => {
        if (document.activeElement && area.contains(document.activeElement))
          first(new Event('focusin'));
      }, 0);
    }
    function first(e: Event) {
      // Help itself is not the tool: the learner asked for a guide, so leave the tour be.
      if (
        e.target instanceof Element &&
        e.target.closest('.guide-help, [data-testid="guide-bubble"]')
      )
        return;
      stop();
      // After the tap has done its own work; not over a guide the learner already opened.
      setTimeout(() => {
        if (!run && !menuOpen && tourGuide) begin(tourGuide);
      }, 0);
    }
    area.addEventListener('pointerdown', first, true);
    area.addEventListener('keydown', first, true);
    area.addEventListener('focusin', first, true);
    window.addEventListener('blur', intoFrame);
    return stop;
  });

  onMount(() => {
    const again = () => {
      if (run) measure();
    };
    window.addEventListener('resize', again);
    window.addEventListener('scroll', again, true);
    if (tour && tourGuide) {
      let seen: boolean;
      try {
        seen = window.localStorage.getItem(tourKey(tool)) !== null;
      } catch {
        seen = true; // storage blocked: don't start a tour that can't be remembered
      }
      // After the tool has mounted and set its stage, so hidden steps are left out (GD-7).
      if (!seen && !tourOnTouch) void tick().then(() => tourGuide && begin(tourGuide));
    }
    return () => {
      window.removeEventListener('resize', again);
      window.removeEventListener('scroll', again, true);
    };
  });
</script>

<svelte:window onkeydown={keys} />

<div class="guide-help">
  <button
    type="button"
    class="help"
    data-guide="help"
    aria-expanded={menuOpen}
    aria-controls={menuId}
    onclick={() => (menuOpen = !menuOpen)}
  >
    {t('guide_help')}
  </button>
  {#if menuOpen}
    <div class="menu" id={menuId} role="region" aria-label={t('guide_help_title')}>
      {#if tourGuide}
        <button type="button" class="link" onclick={() => tourGuide && begin(tourGuide)}>
          {t('guide_tour_replay')}
        </button>
      {/if}
      {#if tasks.length}
        <h3>{t('guide_how_do_i')}</h3>
        <ul>
          {#each tasks as g (g.id)}
            <li>
              <button type="button" class="link" data-task={g.id} onclick={() => begin(g)}>
                {g.title}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if print}
        <p class="print"><a href={print}>{t('guide_print')}</a></p>
      {/if}
      <button type="button" onclick={() => (menuOpen = false)}>{t('guide_close')}</button>
    </div>
  {/if}
</div>

{#if guide && run}
  <div class="layer" use:onBody={toBody}>
    <div class="scrim" class:whole={!ring} aria-hidden="true"></div>
    {#if ring}
      <div
        class="ring"
        aria-hidden="true"
        style:left={`${String(ring.x)}px`}
        style:top={`${String(ring.y)}px`}
        style:width={`${String(ring.width)}px`}
        style:height={`${String(ring.height)}px`}
      ></div>
    {/if}
    <div
      class="bubble"
      role="dialog"
      aria-modal="false"
      aria-labelledby="guide-bubble-title"
      tabindex="-1"
      data-testid="guide-bubble"
      bind:this={bubble}
      style:left={place ? `${String(place.x)}px` : undefined}
      style:top={place ? `${String(place.y)}px` : undefined}
      style:max-height={place ? `${String(place.maxHeight)}px` : undefined}
    >
      <p class="title" id="guide-bubble-title">{guide.title}</p>
      <div aria-live="polite">
        {#if finished}
          <p>{t('guide_finished')}</p>
        {:else if step}
          <p class="count">
            {t('guide_step')
              .replace('{n}', String(run.at + 1))
              .replace('{m}', String(guide.steps.length))}
          </p>
          <p class="say">{step.say}</p>
          {#if !ring}<p class="muted">{t('guide_not_here')}</p>{/if}
        {/if}
      </div>
      {#if finished || step}
        <GuideSpeak text={finished ? t('guide_finished') : (step?.say ?? '')} {voice} {words} />
      {/if}
      <div class="buttons">
        {#if finished}
          <button type="button" class="primary" onclick={end}>{t('guide_done')}</button>
        {:else}
          <button type="button" onclick={() => move(skipRun(run ?? startRun(0)))}>
            {t('guide_skip')}
          </button>
          <button
            type="button"
            disabled={run.at === 0}
            onclick={() => move(backStep(run ?? startRun(0)))}
          >
            {t('guide_back')}
          </button>
          {#if run.at < run.steps - 1}
            <button
              type="button"
              class="primary"
              onclick={() => move(nextStep(run ?? startRun(0)))}
            >
              {t('guide_next')}
            </button>
          {:else if !guide.done_when}
            <button
              type="button"
              class="primary"
              onclick={() => move(nextStep(run ?? startRun(0)))}
            >
              {t('guide_done')}
            </button>
          {/if}
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .guide-help {
    position: relative;
    display: inline-block;
  }

  .help,
  .menu > button,
  .buttons button {
    min-height: var(--tap);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }

  .buttons .primary {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  .buttons button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .menu {
    position: absolute;
    z-index: 30;
    inset-inline-end: 0;
    margin-top: var(--space-2);
    width: min(18rem, calc(100vw - 2rem));
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  .menu h3 {
    margin: var(--space-3) 0 var(--space-1);
    font-size: var(--text-base);
  }

  .menu ul {
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .menu .print {
    margin: 0 0 var(--space-3);
  }

  .menu .print a {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
  }

  .link {
    min-height: var(--tap);
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-link);
    font: inherit;
    text-align: start;
    text-decoration: underline;
    cursor: pointer;
  }

  .scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    pointer-events: none;
  }

  .scrim.whole {
    background: color-mix(in srgb, var(--color-text) 45%, transparent);
  }

  .ring {
    position: fixed;
    z-index: 41;
    pointer-events: none;
    border: 3px solid var(--color-focus);
    border-radius: var(--radius);
    box-shadow: 0 0 0 100vmax color-mix(in srgb, var(--color-text) 45%, transparent);
  }

  .bubble {
    position: fixed;
    z-index: 42;
    left: 0.5rem;
    top: 0.5rem;
    width: min(20rem, calc(100vw - 1rem));
    overflow-y: auto;
    padding: var(--space-3);
    background: var(--color-surface);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  /* The bubble takes focus so its words are read first; the ring, not an outline, marks the control. */
  .bubble:focus {
    outline: none;
  }

  .bubble p {
    margin: 0 0 var(--space-2);
  }

  .title {
    font-weight: 700;
  }

  .count,
  .muted {
    color: var(--color-muted);
    font-size: var(--text-sm);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    justify-content: flex-end;
  }

  @media (prefers-reduced-motion: no-preference) {
    .ring {
      transition:
        left 0.2s,
        top 0.2s,
        width 0.2s,
        height 0.2s;
    }
  }
</style>
