<script lang="ts">
  // The STEM Brief flipbook (newsletter spec NL-20 to NL-26): a published adult issue from the
  // public archive, read as pages without signing in. Swipe, the buttons or the arrow keys turn
  // the page (Home and End too); each turn moves focus to the new page's heading and says "Page 3
  // of 6". No page-turn animation, so reduced motion is always respected. The reading bar
  // (Explore Robots For All, Download PDF, Back to the STEM Brief) can hide and comes back on a
  // tap. Items link to the real app pages; the last page has three doors. Opens and downloads are
  // counted anonymously; the issue is kept on the phone by the archive for reading offline.
  import { onMount, tick } from 'svelte';
  import { safeHref } from '../news/news';
  import SponsorBlock from './SponsorBlock.svelte';
  import { type ArchiveIssue, archiveHref, loadArchive, monthFrom } from '../newsletter/archive';
  import {
    type FlipPage,
    countFlip,
    flipEdition,
    flipPages,
    issueFrom,
    pdfHref
  } from '../newsletter/flipbook';

  interface Props {
    labels: Record<string, string>;
    lang: string;
  }
  let { labels, lang }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;

  let month = $state<string | null>(null);
  let issue = $state<ArchiveIssue | null>(null);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  let offline = $state(false);
  let at = $state(0);
  let barShown = $state(true);
  let said = $state('');
  let stage = $state<HTMLElement>();

  const pages = $derived<FlipPage[]>(issue ? flipPages(issue) : []);
  const page = $derived(pages[at]);
  const pdf = $derived(pdfHref(issue?.pdf));
  const back = $derived(month ? archiveHref(month, lang) : `${prefix}/newsletter/`);

  onMount(async () => {
    month = monthFrom(location.pathname, location.search);
    const special = issueFrom(location.search);
    if (!month) {
      status = 'missing';
      return;
    }
    let store: Storage | null;
    try {
      store = window.localStorage;
    } catch {
      store = null;
    }
    const got = await loadArchive(fetch, store, month, lang);
    const found = got?.archive.issues.find((i) => i.special === special) ?? null;
    if (!got || !found) {
      status = 'missing';
      return;
    }
    issue = flipEdition(found, {
      supporting: t('newsletter_flip_supporting'),
      line: t('newsletter_flip_cover_line')
    });
    offline = got.offline;
    status = 'ready';
    if (!offline) void countFlip(fetch, month, special, 'open');
  });

  async function turn(to: number) {
    const next = Math.max(0, Math.min(pages.length - 1, to));
    if (next === at) return;
    at = next;
    said = fill('newsletter_flip_at', { n: at + 1, total: pages.length });
    await tick();
    stage?.querySelector<HTMLElement>('[data-page-heading]')?.focus({ preventScroll: true });
    stage?.scrollIntoView({ block: 'nearest' });
  }

  function onKey(e: KeyboardEvent) {
    if (status !== 'ready') return;
    const typing = (e.target as HTMLElement | null)?.closest('input, textarea, select');
    if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
    const keys: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      PageDown: at + 1,
      PageUp: at - 1,
      Home: 0,
      End: pages.length - 1
    };
    const to = keys[e.key];
    if (to === undefined) return;
    e.preventDefault();
    void turn(to);
  }

  // A swipe turns the page; a tap on the page brings the hidden bar back.
  let startX = 0;
  let startY = 0;
  let moved = false;
  function down(e: PointerEvent) {
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
  }
  function up(e: PointerEvent) {
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      moved = true;
      void turn(dx < 0 ? at + 1 : at - 1);
    }
  }
  function tap(e: MouseEvent) {
    if (moved) return;
    if ((e.target as HTMLElement | null)?.closest('a, button')) return;
    // NL-48: the whole STEM Brief cover opens the issue's first page.
    if (page?.kind === 'cover' && page.brief) {
      barShown = true;
      void turn(1);
      return;
    }
    if (barShown) return;
    barShown = true;
  }

  /** The date bar: the issue's month in the page's language ("December 2026"). */
  const monthName = $derived.by(() => {
    if (!month) return '';
    try {
      return new Intl.DateTimeFormat(lang, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC'
      }).format(new Date(`${month}-01T00:00:00Z`));
    } catch {
      return month;
    }
  });

  function downloaded() {
    if (month && issue) void countFlip(fetch, month, issue.special, 'download');
  }
</script>

<svelte:window onkeydown={onKey} />

{#if status === 'loading'}
  <p>{t('newsletter_archive_loading')}</p>
{:else if status === 'missing' || !issue || !page}
  <p>{t('newsletter_archive_missing')}</p>
  <p><a href={back}>{t('newsletter_flip_back')}</a></p>
{:else}
  <section class="flipbook" aria-label={t('newsletter_flip_brand')}>
    {#if barShown}
      <nav class="bar" aria-label={t('newsletter_flip_bar')}>
        <a class="bar-link" href={`${prefix}/`}>{t('newsletter_flip_explore')}</a>
        {#if pdf}
          <a class="bar-link" href={pdf} download onclick={downloaded}>
            {t('newsletter_flip_pdf')}
          </a>
        {/if}
        <a class="bar-link" href={back}>{t('newsletter_flip_back')}</a>
        <button type="button" class="bar-hide" onclick={() => (barShown = false)}>
          {t('newsletter_flip_hide')}
        </button>
      </nav>
    {:else}
      <p class="hint">{t('newsletter_flip_tap')}</p>
    {/if}
    {#if offline}<p class="muted">{t('newsletter_archive_offline')}</p>{/if}

    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <article
      class="page"
      bind:this={stage}
      data-page={at + 1}
      onpointerdown={down}
      onpointerup={up}
      onclick={tap}
    >
      {#if page.kind === 'cover' && page.brief}
        <!-- NL-47, NL-48: masthead, the supporting line under it, the date bar, the cover line.
             No teasers; the whole cover opens the first page. Never in the logo lock-up. -->
        <p class="brand">{t('newsletter_flip_brand')}</p>
        <p class="supporting" data-supporting-line>{page.brief.supporting}</p>
        <p class="date-bar">
          {monthName}{#if issue.special > 0}
            · {t('news_special')}{/if}
        </p>
        <h2 class="cover-line" tabindex="-1" data-page-heading>{page.brief.line}</h2>
        <p>
          <button type="button" class="button" onclick={() => turn(1)}>
            {t('newsletter_flip_open')}
          </button>
        </p>
      {:else if page.kind === 'cover'}
        <p class="brand">{t('newsletter_flip_brand')}</p>
        {#if issue.special > 0}<p class="muted">{t('news_special')}</p>{/if}
        <h2 tabindex="-1" data-page-heading>{page.title}</h2>
        {#if page.contents.length}
          <h3>{t('newsletter_flip_contents')}</h3>
          <ol class="contents">
            {#each page.contents as c (c.page)}
              <li>
                <button type="button" class="link-button" onclick={() => turn(c.page - 1)}>
                  {c.title}
                </button>
                <span class="muted">{fill('newsletter_flip_page', { n: c.page })}</span>
              </li>
            {/each}
          </ol>
        {/if}
        <p class="muted">{t('newsletter_flip_help')}</p>
      {:else if page.kind === 'section'}
        <h2 tabindex="-1" data-page-heading>
          {page.heading
            ? page.more
              ? fill('newsletter_flip_continued', { heading: page.heading })
              : page.heading
            : issue.title}
        </h2>
        {#each page.blocks as block, j (j)}
          {#if block.type === 'text'}
            <p>{block.text}</p>
          {:else if block.type === 'items'}
            <ul class="items">
              {#each block.items ?? [] as item, k (k)}
                {@const href = safeHref(item.href, false, prefix)}
                <li>
                  {#if item.title}
                    {#if href}<a {href}><strong>{item.title}</strong></a>{:else}<strong>
                        {item.title}
                      </strong>{/if}
                  {/if}
                  {#if item.text}<span>{item.text}</span>{/if}
                </li>
              {/each}
            </ul>
          {:else if block.type === 'button'}
            {@const href = safeHref(block.href, false, prefix)}
            {#if href}<p><a class="button" {href}>{block.text}</a></p>{/if}
          {:else if block.type === 'sponsor'}
            <SponsorBlock {block} label={t('news_sponsor_label')} />
          {/if}
        {/each}
      {:else}
        <h2 tabindex="-1" data-page-heading>{t('newsletter_flip_doors')}</h2>
        <ul class="doors">
          <li>
            <h3>{t('newsletter_flip_door_try')}</h3>
            <p>{t('newsletter_flip_door_try_about')}</p>
            <p class="door-links">
              <a class="button" href={`${prefix}/lessons/`}>{t('newsletter_flip_door_lessons')}</a>
              <a class="button" href={`${prefix}/code/`}>{t('newsletter_flip_door_simulator')}</a>
            </p>
          </li>
          <li>
            <h3>{t('newsletter_flip_door_events')}</h3>
            <p>{t('newsletter_flip_door_events_about')}</p>
            <p class="door-links">
              <a class="button" href={`${prefix}/competitions/`}>
                {t('newsletter_flip_door_events')}
              </a>
            </p>
          </li>
          <li>
            <h3>{t('newsletter_flip_door_foundations')}</h3>
            <p>{t('newsletter_flip_door_foundations_about')}</p>
            <p class="door-links">
              <a class="button" href={`${prefix}/for-foundations/`}>
                {t('newsletter_flip_door_foundations')}
              </a>
            </p>
          </li>
        </ul>
      {/if}
    </article>

    <div class="turns">
      <button
        type="button"
        class="turn"
        disabled={at === 0}
        aria-label={t('newsletter_flip_prev')}
        onclick={() => turn(at - 1)}
      >
        ‹
      </button>
      <span class="where">{fill('newsletter_flip_at', { n: at + 1, total: pages.length })}</span>
      <button
        type="button"
        class="turn"
        disabled={at === pages.length - 1}
        aria-label={t('newsletter_flip_next')}
        onclick={() => turn(at + 1)}
      >
        ›
      </button>
    </div>
    <p class="visually-hidden" aria-live="polite">{said}</p>
    <p><a href={back}>{t('newsletter_flip_plain')}</a></p>
  </section>
{/if}

<style>
  .flipbook {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1, 0.25rem) var(--space-2);
    align-items: center;
    border-block-end: 1px solid var(--color-border);
    padding-block-end: var(--space-1, 0.25rem);
  }
  .bar-link {
    min-block-size: 44px;
    display: inline-flex;
    align-items: center;
    font-weight: 700;
  }
  .bar-hide,
  .link-button {
    min-block-size: 44px;
    background: transparent;
    border: 0;
    padding: 0;
    color: var(--color-link);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .bar-hide {
    margin-inline-start: auto;
  }
  .hint {
    margin: 0;
    font-size: 0.875rem;
    color: var(--color-muted);
  }
  .page {
    background: var(--color-surface);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3);
    min-block-size: 60vh;
    touch-action: pan-y;
    overflow-wrap: anywhere;
  }
  .page h2 {
    margin-top: 0;
  }
  .page h2:focus {
    outline: none;
  }
  .page h2:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .brand {
    font-weight: 700;
    margin-top: 0;
  }
  .supporting {
    margin-top: -0.5rem;
    font-style: italic;
  }
  .date-bar {
    border-top: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
    padding: 0.25rem 0;
  }
  .cover-line {
    font-size: 1.75rem;
    line-height: 1.2;
    margin: 2rem 0;
  }
  .contents li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
    align-items: center;
  }
  .items {
    padding-left: 1.25rem;
  }
  .items span {
    display: block;
  }
  .doors {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .doors h3 {
    margin-block: 0 var(--space-1, 0.25rem);
  }
  .door-links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .turns {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .turn {
    min-block-size: 44px;
    min-inline-size: 44px;
    border-radius: 999px;
    border: 2px solid var(--color-control);
    background: var(--color-bg);
    color: var(--color-text);
    font: inherit;
    font-size: 1.25rem;
    font-weight: 700;
    cursor: pointer;
  }
  .turn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .where {
    font-weight: 700;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
