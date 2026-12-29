<script lang="ts">
  // A bottom sheet for the code editor (code editor redesign CE-8, CE-9): slides up, and closes
  // with a swipe down, the ✕ button, a tap on the dimmed background or Esc. While open it keeps
  // the keyboard's focus inside and gives it back to the button that opened it. Its content stays
  // mounted while closed (the robot world keeps running behind it), just hidden and inert.
  import type { Snippet } from 'svelte';
  import { FOCUSABLE, swipeCloses, wrapFocus } from '../code/tool';
  import { editorIcon } from '../code/icons';

  interface Props {
    open: boolean;
    title: string;
    closeLabel: string;
    onclose: () => void;
    /** 'panel' is about 430 px tall (the robot world); 'menu' grows with its content. */
    size?: 'panel' | 'menu';
    /** A test id for the sheet. */
    id: string;
    /**
     * A modal sheet dims the page and keeps focus inside. The robot world panel is not modal: the
     * top of the program stays visible and usable above it (CE-8).
     */
    modal?: boolean;
    /** The content has its own heading (Build together's panel): the title only names the sheet. */
    titleHidden?: boolean;
    /** Words beside the title (the robot world's result), read out when they change. */
    heading?: Snippet;
    children: Snippet;
  }
  let {
    open,
    title,
    closeLabel,
    onclose,
    size = 'menu',
    id,
    modal = true,
    titleHidden = false,
    heading,
    children
  }: Props = $props();

  let box: HTMLDivElement | undefined = $state();
  let opener: Element | null = null;
  let pull = $state(0);
  let start: { y: number; at: number } | null = null;

  $effect(() => {
    if (open) {
      opener = document.activeElement;
      // Focus the sheet itself once it is shown, so a screen reader starts at its title.
      requestAnimationFrame(() => box?.focus());
    } else if (opener instanceof HTMLElement && box?.contains(document.activeElement)) {
      opener.focus();
    }
  });

  function onkeydown(event: KeyboardEvent) {
    if (!open || !box) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onclose();
      return;
    }
    if (event.key !== 'Tab' || !modal) return;
    const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
    const current = items.includes(document.activeElement as HTMLElement)
      ? (document.activeElement as HTMLElement)
      : null;
    const next = wrapFocus(items, current, event.shiftKey);
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }

  // Swipe down on the handle and title bar to close.
  function down(event: PointerEvent) {
    // A press on ✕ is a tap on ✕, not the start of a swipe (capturing it would swallow the click).
    if (event.target instanceof Element && event.target.closest('button')) return;
    start = { y: event.clientY, at: event.timeStamp };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }
  function move(event: PointerEvent) {
    if (start) pull = Math.max(0, event.clientY - start.y);
  }
  function up(event: PointerEvent) {
    if (!start) return;
    const closes = swipeCloses(
      event.clientY - start.y,
      event.timeStamp - start.at,
      box?.offsetHeight ?? 400
    );
    start = null;
    pull = 0;
    if (closes) onclose();
  }
</script>

<div class="sheet-root" class:open data-testid={`sheet-${id}`}>
  {#if modal}
    <!-- The dimmed background: a tap closes the sheet (the ✕ button does the same for keyboards). -->
    <div class="dim" aria-hidden="true" onclick={onclose}></div>
  {/if}
  <div
    bind:this={box}
    class={['sheet', size]}
    role="dialog"
    aria-modal={modal}
    aria-labelledby={titleHidden ? undefined : `sheet-${id}-title`}
    aria-label={titleHidden ? title : undefined}
    tabindex="-1"
    inert={!open}
    {onkeydown}
    style:translate={pull ? `0 ${pull}px` : null}
  >
    <div
      class="bar"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={() => {
        start = null;
        pull = 0;
      }}
    >
      <span class="handle" aria-hidden="true"></span>
      {#if titleHidden}
        <span class="spacer"></span>
      {:else}
        <h2 id={`sheet-${id}-title`}>
          {#if heading}{@render heading()}{:else}{title}{/if}
        </h2>
      {/if}
      <button type="button" class="close" aria-label={closeLabel} onclick={onclose}>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
        {@html editorIcon('close', 22)}
      </button>
    </div>
    <div class="body">
      {@render children()}
    </div>
  </div>
</div>

<style>
  .sheet-root {
    position: fixed;
    inset: 0;
    z-index: 30;
    pointer-events: none;
  }
  .dim {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--color-on-soft) 40%, transparent);
    opacity: 0;
    transition: opacity 0.2s ease;
  }
  .open .dim {
    opacity: 1;
    pointer-events: auto;
  }
  .sheet {
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    margin-inline: auto;
    max-inline-size: 40rem;
    display: flex;
    flex-direction: column;
    border-radius: 16px 16px 0 0;
    background: var(--color-bg);
    color: var(--color-text);
    box-shadow: 0 -4px 16px color-mix(in srgb, var(--color-on-soft) 25%, transparent);
    transform: translateY(105%);
    visibility: hidden;
    transition:
      transform 0.25s ease,
      visibility 0s linear 0.25s;
  }
  .sheet.panel {
    block-size: min(430px, 85dvh);
  }
  .sheet.menu {
    max-block-size: 85dvh;
  }
  .open .sheet {
    transform: none;
    visibility: visible;
    pointer-events: auto;
    transition: transform 0.25s ease;
  }
  .sheet:focus {
    outline: none;
  }
  /* Reduce motion (CE-13): sheets appear and go without sliding. */
  @media (prefers-reduced-motion: reduce) {
    .sheet,
    .open .sheet,
    .dim {
      transition: none;
    }
  }
  .bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 52px;
    padding: 0.5rem 0.25rem 0 1rem;
    touch-action: none;
    border-block-end: 1px solid var(--color-border);
  }
  .handle {
    position: absolute;
    inset-block-start: 6px;
    inset-inline-start: calc(50% - 20px);
    inline-size: 40px;
    block-size: 4px;
    border-radius: 2px;
    background: var(--color-control);
  }
  h2,
  .spacer {
    flex: 1;
    margin: 0;
    font-size: 1.05rem;
  }
  .close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 48px;
    block-size: 48px;
    border: none;
    border-radius: 24px;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
  }
  .close:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: -3px;
  }
  .body {
    flex: 1;
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.5rem 1rem 1rem;
  }
</style>
