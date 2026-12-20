<script lang="ts">
  // The Build's flipbook (docs/specs/the-build.md TB-10, TB-18, TB-19): one page per screen on a
  // phone, facing pages with thumbnails on a tablet or laptop, and a Class screen for projectors.
  // Swipe, the buttons or the keyboard turn the page (arrows, Home, End); turning moves focus to
  // the new page's heading and says "Page 4 of 8". No page-turn animation at all, so reduced
  // motion is always respected. The bars are the magazine's night stand in both modes; in dark
  // mode the paper pages are only dimmed, never inverted.
  import { onMount, tick } from 'svelte';
  import Magazine from './Magazine.svelte';
  import { whoEnters } from '../../competitions/entrant';
  import {
    type BuildIssue,
    collect,
    loadIssue,
    monthFromAddress,
    specialFromAddress,
    viewOf,
    views
  } from '../../thebuild/reader';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    /** For tests and the drafts site: an issue to show without the database. */
    preset?: BuildIssue | null;
  }
  let { labels, lang, preset = null }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const PAGES = 8;

  let issue = $state<BuildIssue | null>(null);
  let state = $state<'loading' | 'ready' | 'signed-out' | 'missing' | 'forbidden'>('loading');
  let offline = $state(false);
  let wide = $state(false);
  let classScreen = $state(false);
  let at = $state(0);
  let said = $state('');
  let viewer = $state<HTMLElement>();
  let stage = $state<HTMLElement>();

  const list = $derived(views(PAGES, wide));
  const shown = $derived(list[at] ?? [1]);
  const where = $derived(
    shown.length === 2
      ? fill('build_flip_at_two', { n: shown[0] ?? 1, next: shown[1] ?? 2, total: PAGES })
      : fill('build_flip_at', { n: shown[0] ?? 1, total: PAGES })
  );

  function store(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  onMount(() => {
    const media = window.matchMedia('(min-width: 48rem)');
    const fit = () => {
      const page = shown[0] ?? 1;
      wide = media.matches;
      at = viewOf(views(PAGES, wide), page);
    };
    fit();
    media.addEventListener('change', fit);
    const full = () => (classScreen = !!document.fullscreenElement);
    document.addEventListener('fullscreenchange', full);
    void open();
    return () => {
      media.removeEventListener('change', fit);
      document.removeEventListener('fullscreenchange', full);
    };
  });

  async function open() {
    if (preset) {
      issue = preset;
      state = 'ready';
      return;
    }
    const month = monthFromAddress(location.pathname, location.search);
    const special = specialFromAddress(location.pathname);
    if (!month) {
      state = 'missing';
      return;
    }
    const reader = await whoEnters();
    const cache = 'caches' in window ? window.caches : null;
    const got = await loadIssue(fetch, reader?.token ?? null, month, special, lang, cache);
    offline = got.offline;
    if (got.forbidden) state = 'forbidden';
    else if (got.issue) {
      issue = got.issue;
      state = 'ready';
      collect(store(), month, special);
    } else state = !reader && !got.issue ? 'signed-out' : 'missing';
  }

  async function go(view: number) {
    const next = Math.max(0, Math.min(list.length - 1, view));
    if (next === at) return;
    at = next;
    said = where;
    await tick();
    const heading = stage?.querySelector<HTMLElement>('h1, h2');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    stage?.scrollIntoView({ block: 'nearest' });
  }

  function onKey(e: KeyboardEvent) {
    if (state !== 'ready' || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
    const moves: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      PageUp: at - 1,
      PageDown: at + 1,
      Home: 0,
      End: list.length - 1
    };
    const to = moves[e.key];
    if (to === undefined) return;
    e.preventDefault();
    void go(to);
  }

  // Swipe: a mostly sideways drag of 50 px or more turns the page; the buttons always do too.
  let startX = 0;
  let startY = 0;
  function down(e: PointerEvent) {
    startX = e.clientX;
    startY = e.clientY;
  }
  function up(e: PointerEvent) {
    const dx = e.clientX - startX;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(e.clientY - startY) * 1.5) return;
    void go(dx < 0 ? at + 1 : at - 1);
  }

  async function toggleClass() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (viewer?.requestFullscreen) await viewer.requestFullscreen().catch(() => undefined);
    classScreen = !!document.fullscreenElement;
  }
</script>

<svelte:window onkeydown={onKey} />

{#if state === 'loading'}
  <p>{t('build_flip_loading')}</p>
{:else if state === 'signed-out'}
  <p>{t('build_flip_signed_out')}</p>
  <p>
    <a href={`${prefix}/class/`}>{t('news_signin_learner')}</a> ·
    <a href={`${prefix}/account/`}>{t('news_signin_adult')}</a>
  </p>
{:else if state === 'forbidden'}
  <p>{t('build_flip_forbidden')}</p>
  <p><a href={`${prefix}/junior/`}>{t('lesson_phase_junior')}</a></p>
{:else if state === 'missing' || !issue}
  <p>{t('build_flip_missing')}</p>
  <p><a href={`${prefix}/build/`}>{t('build_flip_shelf')}</a></p>
{:else}
  <section
    class={classScreen ? 'viewer class-screen' : 'viewer'}
    bind:this={viewer}
    aria-label={t('build_flip_title')}
    lang={issue.lang}
  >
    <div class="bar bar-head">
      <a class="bar-link" href={`${prefix}/build/`}>{t('build_flip_shelf')}</a>
      <span class="where">{where}</span>
      <button
        type="button"
        class="bar-button class-button"
        aria-pressed={classScreen}
        onclick={toggleClass}
      >
        {classScreen ? t('build_flip_class_leave') : t('build_flip_class')}
      </button>
    </div>
    {#if offline}<p class="note">{t('build_flip_offline')}</p>{/if}
    <div class="stage" bind:this={stage} onpointerdown={down} onpointerup={up} role="presentation">
      <Magazine
        {labels}
        issue={issue.learners}
        month={issue.month}
        number={issue.number ?? 1}
        lang={issue.lang}
        pictures={issue.pictures}
        only={shown}
        spread={shown.length === 2}
      />
    </div>
    <div class="bar bar-foot">
      <button
        type="button"
        class="bar-button turn"
        disabled={at === 0}
        onclick={() => go(at - 1)}
        aria-label={t('build_flip_prev')}
      >
        <span aria-hidden="true">←</span>
      </button>
      <nav class="pages" aria-label={t('build_flip_pages')}>
        <ol>
          {#each list as view, i (i)}
            <li>
              <button
                type="button"
                class={i === at ? 'thumb now' : 'thumb'}
                aria-current={i === at ? 'page' : undefined}
                aria-label={fill('build_flip_go', { n: view.join('–') })}
                onclick={() => go(i)}
              >
                {view.join('–')}
              </button>
            </li>
          {/each}
        </ol>
      </nav>
      <button
        type="button"
        class="bar-button turn"
        disabled={at === list.length - 1}
        onclick={() => go(at + 1)}
        aria-label={t('build_flip_next')}
      >
        <span aria-hidden="true">→</span>
      </button>
    </div>
    <p class="visually-hidden" aria-live="polite">{said}</p>
    <p class="help">{t('build_flip_help')}</p>
  </section>
{/if}

<style>
  /* The stand around the magazine: night in both modes (hand-off §3d). */
  .viewer {
    background: var(--color-build-night-1);
    color: var(--color-build-on-night);
    border-radius: var(--radius-card, 12px);
    padding-block: 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .viewer.class-screen {
    border-radius: 0;
    block-size: 100vh;
    justify-content: space-between;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-inline: 0.75rem;
    flex-wrap: wrap;
  }
  .where {
    font-weight: 700;
    font-size: 0.9rem;
  }
  .bar-link {
    color: var(--color-build-on-night);
    font-weight: 700;
    min-block-size: 44px;
    display: inline-flex;
    align-items: center;
  }
  .bar-button {
    min-block-size: 44px;
    min-inline-size: 44px;
    padding-inline: 0.75rem;
    border-radius: 999px;
    border: 2px solid var(--color-build-on-night);
    background: transparent;
    color: var(--color-build-on-night);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .bar-button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .bar-button:focus-visible,
  .bar-link:focus-visible,
  .thumb:focus-visible {
    outline: 3px solid var(--color-build-gold);
    outline-offset: 2px;
  }
  .turn {
    font-size: 1.25rem;
  }
  .note,
  .help {
    margin: 0;
    padding-inline: 0.75rem;
    font-size: 0.85rem;
    color: var(--color-build-on-night-muted);
  }
  .stage {
    touch-action: pan-y;
    padding-inline: 0.5rem;
  }
  /* The heading that takes focus after a turn is not a control: no ring over the text below. */
  .stage :global([tabindex='-1']:focus) {
    outline: none;
  }
  .class-screen .stage {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    /* A page fills the screen's height: 792 high for 560 wide. */
    --build-page-max: calc((100vh - 9rem) * 560 / 792);
  }
  .class-screen .stage :global(.magazine.spread) {
    inline-size: calc(2 * (100vh - 9rem) * 560 / 792);
  }
  .class-screen .help,
  .class-screen .note {
    display: none;
  }
  /* The paper pages are never inverted; at night they are only dimmed (hand-off §3d). */
  @media (prefers-color-scheme: dark) {
    .stage :global(.page) {
      filter: brightness(0.9);
    }
  }
  :global(:root[data-theme='dark']) .stage :global(.page) {
    filter: brightness(0.9);
  }
  :global(:root[data-theme='light']) .stage :global(.page) {
    filter: none;
  }
  .pages ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    gap: 0.25rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  .thumb {
    min-inline-size: 44px;
    min-block-size: 44px;
    border-radius: 8px;
    border: 2px solid var(--color-build-night-3);
    background: var(--color-build-night-2);
    color: var(--color-build-on-night);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .thumb.now {
    background: var(--color-build-gold);
    color: var(--color-build-on-gold);
    border-color: var(--color-build-gold);
  }
  @media (max-width: 47.99rem) {
    /* On a phone the eight page buttons wrap under the arrows. */
    .bar-foot .pages {
      order: 3;
      inline-size: 100%;
    }
    /* Class screen is for a tablet or laptop on a projector (hand-off §3). */
    .class-button {
      display: none;
    }
  }
</style>
