<script lang="ts">
  // The Build's flipbook (docs/specs/the-build.md TB-10, TB-12, TB-18, TB-19): one page per
  // screen on a phone, facing pages with thumbnails on a tablet or laptop, and a Class screen for
  // projectors. Swipe, the buttons or the keyboard turn the page (arrows, Home, End); turning
  // moves focus to the new page's heading and says "Page 4 of 8". Tab moves through the stories
  // and Enter (or a tap on a story) reads it big in the reading view. No page-turn animation at
  // all, so reduced motion is always respected. The bars are the magazine's night stand in both
  // modes; in dark mode the paper pages are only dimmed, never inverted.
  import RegisterWays from '../RegisterWays.svelte';
  import { onMount, tick } from 'svelte';
  import Magazine from './Magazine.svelte';
  import ReadingView from './ReadingView.svelte';
  import { type BuildIssue, edition, viewOf, views } from '../../thebuild/reader';
  import { bookletAddress, openIssue, textAddress } from '../../thebuild/open';
  import { readingStories } from '../../thebuild/stories';
  import { wantsBigText } from '../../thebuild/reading';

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

  let issue = $state<BuildIssue | null>(null);
  let status = $state<'loading' | 'ready' | 'signed-out' | 'missing' | 'forbidden'>('loading');
  let offline = $state(false);
  let wide = $state(false);
  let classScreen = $state(false);
  let at = $state(0);
  let said = $state('');
  let viewer = $state<HTMLElement>();
  let stage = $state<HTMLElement>();
  /** The story open in the reading view, or -1. */
  let reading = $state(-1);
  let textHref = $state('?view=text');
  let bookletHref = $state('?view=booklet');

  const ed = $derived(issue ? edition(issue.learners) : null);
  const PAGES = $derived(ed?.pages ?? 8);
  const list = $derived(views(PAGES, wide));
  const shown = $derived(list[at] ?? [1]);
  const where = $derived(
    shown.length === 2
      ? fill('build_flip_at_two', { n: shown[0] ?? 1, next: shown[1] ?? 2, total: PAGES })
      : fill('build_flip_at', { n: shown[0] ?? 1, total: PAGES })
  );
  const stories = $derived(issue ? readingStories(issue.learners, t, fill) : []);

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
    textHref = textAddress();
    bookletHref = bookletAddress();
    const got = preset
      ? { state: 'ready' as const, issue: preset, offline: false }
      : await openIssue(lang);
    offline = got.offline;
    issue = got.issue;
    status = got.state;
    // A large font or 200% zoom: the pages' print would be too small, so read big first.
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (got.issue && wantsBigText(root, window.outerWidth, window.innerWidth)) reading = 0;
  }

  // Each story's heading on the pages shown becomes a stop for Tab (Enter reads it big), and a
  // tap anywhere in its box reads it big.
  const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
  $effect(() => {
    const pages = shown;
    const all = stories;
    const root = stage;
    if (status !== 'ready' || !root) return;
    void tick().then(() => {
      const headings = [...root.querySelectorAll<HTMLElement>('h1, h2, h3')];
      all.forEach((story, i) => {
        if (!pages.includes(story.page)) return;
        const h =
          headings.find((x) => !x.dataset['read'] && norm(x.textContent) === norm(story.title)) ??
          (story.id === 'note' ? root.querySelector<HTMLElement>('aside.note') : null);
        if (!h) return;
        h.tabIndex = 0;
        h.dataset['read'] = String(i);
        const box = h.tagName === 'ASIDE' ? h : h.parentElement;
        if (box && box !== root) box.dataset['readBox'] = String(i);
      });
    });
  });

  async function go(view: number) {
    const next = Math.max(0, Math.min(list.length - 1, view));
    if (next === at) return;
    at = next;
    said = where;
    await tick();
    const heading = stage?.querySelector<HTMLElement>('h1, h2');
    if (heading) {
      if (!heading.dataset['read']) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    stage?.scrollIntoView({ block: 'nearest' });
  }

  function onKey(e: KeyboardEvent) {
    if (status !== 'ready' || reading >= 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement | null;
    if (e.key === 'Enter' && el?.dataset['read']) {
      e.preventDefault();
      reading = Number(el.dataset['read']);
      return;
    }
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
  let swiped = false;
  function down(e: PointerEvent) {
    startX = e.clientX;
    startY = e.clientY;
    swiped = false;
  }
  function up(e: PointerEvent) {
    const dx = e.clientX - startX;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(e.clientY - startY) * 1.5) return;
    swiped = true;
    void go(dx < 0 ? at + 1 : at - 1);
  }

  function tap(e: MouseEvent) {
    if (swiped) return;
    const el = e.target as HTMLElement | null;
    if (!el || el.closest('a, button, summary, details, input')) return;
    const box = el.closest<HTMLElement>('[data-read-box]');
    if (box) reading = Number(box.dataset['readBox']);
  }

  async function closeReading() {
    const story = stories[reading];
    reading = -1;
    if (!story) return;
    const view = viewOf(list, story.page);
    if (view !== at) {
      at = view;
      said = where;
    }
    await tick();
    await tick();
    stage?.querySelector<HTMLElement>(`[data-read="${stories.indexOf(story)}"]`)?.focus();
  }

  async function toggleClass() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (viewer?.requestFullscreen) await viewer.requestFullscreen().catch(() => undefined);
    classScreen = !!document.fullscreenElement;
  }
</script>

<svelte:window onkeydown={onKey} />

{#if status === 'loading'}
  <p>{t('build_flip_loading')}</p>
{:else if status === 'signed-out'}
  <!-- The Build needs registering (access and profile AP-3, AP-a2c2). -->
  <RegisterWays
    reason={t('build_flip_signed_out')}
    {labels}
    learnerHref={`${prefix}/class/`}
    adultHref={`${prefix}/account/`}
  />
{:else if status === 'forbidden'}
  <p>{t('build_flip_forbidden')}</p>
  <p><a href={`${prefix}/junior/`}>{t('lesson_phase_junior')}</a></p>
{:else if status === 'missing' || !issue}
  <p>{t('build_flip_missing')}</p>
  <p><a href={`${prefix}/build/`}>{t('build_flip_shelf')}</a></p>
{:else}
  <section
    class={classScreen ? 'viewer class-screen' : 'viewer'}
    bind:this={viewer}
    aria-label={t('build_flip_title')}
    lang={issue.lang}
  >
    <a class="text-link" href={textHref}>{t('build_text_link')}</a>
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
    <div
      class="stage"
      bind:this={stage}
      onpointerdown={down}
      onpointerup={up}
      onclick={tap}
      role="presentation"
    >
      <Magazine
        {labels}
        issue={ed?.monthly ?? issue.learners}
        special={ed?.special ?? null}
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
    <p class="help"><a class="booklet-link" href={bookletHref}>{t('build_flip_booklet')}</a></p>
  </section>
  {#if reading >= 0}
    <ReadingView {labels} lang={issue.lang} {stories} bind:at={reading} onclose={closeReading} />
  {/if}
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
  .text-link {
    align-self: flex-start;
    margin-inline: 0.75rem;
    color: var(--color-build-on-night);
    font-size: 0.9rem;
  }
  .booklet-link {
    color: var(--color-build-on-night);
  }
  .booklet-link:focus-visible,
  .text-link:focus-visible,
  .stage :global([data-read]:focus-visible) {
    outline: 3px solid var(--color-build-gold);
    outline-offset: 2px;
  }
  .stage :global([data-read-box]) {
    cursor: pointer;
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
