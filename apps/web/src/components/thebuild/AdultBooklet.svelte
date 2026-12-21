<script lang="ts">
  // The adult edition's Booklet to print (docs/specs/the-build.md TB-13, TB-14): the month's issue
  // from the public archive, its blocks measured in an A5 column and packed into pages (a block
  // never splits; a list splits between its items; a headline stays with what follows), after a
  // cover with the issue's contents and before a back page, padded with Notes pages to a multiple
  // of four, then imposed two to a side on A4 landscape like the learners' booklet. Always paper
  // colours, in colour or black and white. Prints are counted (kind newsletter) when "counting" is
  // on. The imposed sheets read in printing order, so they are inert: the archive page is the
  // issue to read.
  import { onMount, tick } from 'svelte';
  import {
    type NewsBlock,
    type NewsItem,
    safeHref,
    sponsorLast,
    sponsorLogo
  } from '../../news/news';
  import { type ArchiveIssue, archiveHref, loadArchive, monthFrom } from '../../newsletter/archive';
  import { bookletSheets, impose, paddedPages, paginate, printItem } from '../../thebuild/booklet';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    counting?: boolean;
  }
  let { labels, lang, counting = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;

  interface Unit {
    block: NewsBlock;
    item?: NewsItem;
    first?: boolean;
  }

  let month = $state<string | null>(null);
  let issue = $state<ArchiveIssue | null>(null);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  let units = $state<Unit[]>([]);
  let content = $state<Unit[][] | null>(null);
  let ink = $state<'colour' | 'bw'>('colour');
  let measure = $state<HTMLElement | null>(null);
  let cap = $state<HTMLElement | null>(null);

  const total = $derived(content ? paddedPages(content.length) : 0);
  const sides = $derived(total ? impose(total) : []);
  const headlines = $derived(
    (issue?.blocks ?? []).filter((b) => b.type === 'headline' && b.text).map((b) => b.text ?? '')
  );

  onMount(async () => {
    month = monthFrom(location.pathname, location.search);
    const special = Number(new URLSearchParams(location.search).get('issue') ?? 0);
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
    if (!found) {
      status = 'missing';
      return;
    }
    issue = found;
    units = sponsorLast(found.blocks).flatMap((block): Unit[] =>
      block.type === 'items'
        ? (block.items ?? []).map((item, k) => ({ block, item, first: k === 0 }))
        : [{ block }]
    );
    status = 'ready';
    // Measure every block in an A5 column, then pack the pages.
    await tick();
    if (!measure || !cap) return;
    const heights = [...measure.querySelectorAll<HTMLElement>('.unit')].map(
      (el) => el.offsetHeight
    );
    content = paginate(
      heights,
      cap.offsetHeight,
      units.map((u) => u.block.type === 'headline')
    ).map((page) => page.map((i) => units[i]).filter((u): u is Unit => u !== undefined));
    if (counting) {
      await tick();
      void import('../../impact/prints-start');
    }
  });

  const monthName = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return new Date(Date.UTC(y ?? 2000, (mo ?? 1) - 1, 1)).toLocaleDateString(
      lang === 'en' ? 'en-ZA' : lang,
      { month: 'long', year: 'numeric', timeZone: 'UTC' }
    );
  };
  /** A link printed as words: our own pages under the site's name, others without https://. */
  const printed = (href: string | undefined) => {
    const safe = safeHref(href, false, prefix);
    if (!safe) return '';
    if (safe.startsWith('/')) return `robotsforall.org.za${safe}`;
    return safe.replace(/^https?:\/\//, '');
  };
</script>

{#snippet unitOf(u: Unit)}
  {#if u.block.type === 'headline'}
    <h3 class="u-head">{u.block.text}</h3>
  {:else if u.block.type === 'text'}
    <p class="u-text">{u.block.text}</p>
  {:else if u.block.type === 'items' && u.item}
    <div class={u.first ? 'u-item first' : 'u-item'}>
      {#if u.item.title}<strong>{u.item.title}</strong>{/if}
      {#if u.item.text}<span>{u.item.text}</span>{/if}
      {#if printed(u.item.href)}<span class="u-link">{printed(u.item.href)}</span>{/if}
    </div>
  {:else if u.block.type === 'button'}
    <p class="u-button">
      <strong>{u.block.text}</strong>
      {#if printed(u.block.href)}<span class="u-link">{printed(u.block.href)}</span>{/if}
    </p>
  {:else if u.block.type === 'sponsor'}
    <p class="u-sponsor">
      <span class="u-sponsor-label">{t('news_sponsor_label')}</span>
      {#if sponsorLogo(u.block.logo)}<img
          src={sponsorLogo(u.block.logo)}
          alt=""
          width="120"
          height="40"
        />{/if}
      <strong>{u.block.text}</strong>
      {#if printed(u.block.href)}<span class="u-link">{printed(u.block.href)}</span>{/if}
    </p>
  {/if}
{/snippet}

{#snippet pageOf(p: number)}
  <div class="apage" data-page={p}>
    {#if p === 1 && issue && month}
      <div class="cover-band">
        <img class="masthead" src="/thebuild/masthead.svg" alt="The Build" />
        <p class="edition">{t('build_adult_edition')}</p>
      </div>
      <div class="cover-body">
        <p class="when">{monthName(month)}</p>
        <h2 class="cover-title">{issue.title}</h2>
        {#if headlines.length}
          <p class="contents-head">{t('build_adult_contents')}</p>
          <ul class="contents">
            {#each headlines as h, i (i)}<li>{h}</li>{/each}
          </ul>
        {/if}
      </div>
    {:else if p === total}
      <div class="run">
        <span>{t('build_adult_edition')}</span><span>{month ? monthName(month) : ''}</span>
      </div>
      <div class="back">
        <img class="back-logo" src="/icons/logo-color.svg" alt="Robots For All" />
        <p class="back-line">{t('build_adult_back')}</p>
        <p class="back-free">{t('build_adult_free')}</p>
      </div>
    {:else}
      <div class="run">
        <span>{t('build_adult_edition')}</span><span>{month ? monthName(month) : ''}</span>
      </div>
      <div class="body">
        {#if content && p - 2 < content.length}
          {#each content[p - 2] ?? [] as u, i (i)}{@render unitOf(u)}{/each}
        {:else}
          <p class="notes-head">{t('build_adult_notes')}</p>
          <div class="lines"></div>
        {/if}
      </div>
      <div class="folio">{p}</div>
    {/if}
  </div>
{/snippet}

{#if status === 'loading'}
  <p>{t('newsletter_archive_loading')}</p>
{:else if status === 'missing' || !issue || !month}
  <p>{t('newsletter_archive_missing')}</p>
{:else}
  {#if counting && content}
    <span
      hidden
      data-count-print
      data-count-item={printItem(month, issue.special, 'adults')}
      data-count-kind="newsletter"
      data-count-grades=""
      data-count-language={lang}
      data-count-sheets={bookletSheets(total)}
    ></span>
  {/if}
  <div class="controls">
    <h2>{t('build_print_title')}</h2>
    {#if content}
      <p>{fill('build_adult_intro', { sheets: bookletSheets(total), pages: total })}</p>
    {/if}
    <fieldset class="ink">
      <legend>{t('build_print_ink')}</legend>
      <label>
        <input type="radio" bind:group={ink} value="colour" />
        {t('build_print_colour')}
      </label>
      <label><input type="radio" bind:group={ink} value="bw" /> {t('build_print_bw')}</label>
    </fieldset>
    <p class="actions">
      <button type="button" class="button" onclick={() => window.print()} disabled={!content}>
        {t('build_print_print')}
      </button>
      <a href={`${prefix}/build/how-to-print/`}>{t('build_print_how')}</a>
    </p>
    <p><a href={archiveHref(month, lang)}>{t('build_adult_back_link')}</a></p>
    <p class="note">{t('build_adult_order_note')}</p>
  </div>

  {#if !content}
    <!-- The A5 column the blocks are measured in; gone once the pages are packed. -->
    <div class="measure" bind:this={measure} aria-hidden="true">
      <div class="cap" bind:this={cap}></div>
      <div class="body">
        {#each units as u, i (i)}<div class="unit">{@render unitOf(u)}</div>{/each}
      </div>
    </div>
  {:else}
    <div class={ink === 'bw' ? 'sheets bw' : 'sheets'} inert>
      {#each sides as s (`${s.sheet}-${s.side}`)}
        <section class="side">
          <p class="side-label">
            {fill(s.side === 'front' ? 'build_print_side_front' : 'build_print_side_back', {
              n: s.sheet
            })}
          </p>
          <div class="zoom">
            <div class="halves">
              {@render pageOf(s.left)}
              {@render pageOf(s.right)}
            </div>
          </div>
        </section>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .controls {
    margin-block-end: 1rem;
  }
  .ink {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    padding: 0.5rem 1rem 0.75rem;
  }
  .ink label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-block-size: var(--tap);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
  }
  .actions .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .note {
    color: var(--color-muted);
  }

  /* One A5 page: 148 × 210 mm, 12 mm margins; sizes in mm and pt so screen and print agree. */
  .apage {
    position: relative;
    box-sizing: border-box;
    inline-size: 148.5mm;
    block-size: 210mm;
    padding: 12mm 12mm 14mm;
    overflow: hidden;
    background: var(--color-build-paper);
    color: var(--color-build-ink);
    font-size: 9.5pt;
    line-height: 1.4;
  }
  .measure {
    position: absolute;
    inset-inline-start: -9999px;
    inset-block-start: 0;
    visibility: hidden;
    inline-size: 124.5mm;
    font-size: 9.5pt;
    line-height: 1.4;
  }
  /* The column's height: the page less its margins, running head and folio. */
  .cap {
    block-size: 166mm;
  }
  .unit {
    display: flow-root;
  }
  .run {
    display: flex;
    justify-content: space-between;
    gap: 1em;
    padding-block-end: 1.5mm;
    margin-block-end: 4mm;
    border-block-end: 0.3mm solid var(--color-build-line);
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-build-muted);
  }
  .folio {
    position: absolute;
    inset-block-end: 6mm;
    inset-inline: 0;
    text-align: center;
    font-family: var(--font-serif);
    font-weight: 700;
    font-size: 10pt;
  }
  .u-head {
    margin: 0;
    padding-block: 2mm 1.5mm;
    font-family: var(--font-serif);
    font-size: 14pt;
    line-height: 1.2;
    color: var(--color-build-ink);
  }
  .u-text,
  .u-button,
  .u-sponsor {
    margin: 0;
    padding-block-end: 3mm;
  }
  .u-item {
    padding-block-end: 2.5mm;
    padding-inline-start: 4mm;
    border-inline-start: 0.8mm solid var(--color-build-gold);
  }
  .u-item strong,
  .u-item span,
  .u-button span {
    display: block;
  }
  .u-link {
    font-size: 8pt;
    color: var(--color-build-muted);
    overflow-wrap: anywhere;
  }
  .u-sponsor {
    padding: 2mm 3mm;
    border: 0.3mm solid var(--color-build-line);
    font-size: 8pt;
    color: var(--color-build-muted);
  }
  .u-sponsor-label,
  .u-sponsor strong {
    display: block;
  }
  .u-sponsor img {
    inline-size: auto;
    max-inline-size: 30mm;
    max-block-size: 10mm;
    object-fit: contain;
  }
  .notes-head {
    margin: 0 0 4mm;
    font-family: var(--font-serif);
    font-weight: 700;
    font-size: 14pt;
  }
  .lines {
    block-size: 150mm;
    background: repeating-linear-gradient(
      to bottom,
      transparent 0 9mm,
      var(--color-build-line) 9mm 9.3mm
    );
  }
  .cover-band {
    margin: -12mm -12mm 0;
    padding: 12mm 12mm 8mm;
    background: linear-gradient(var(--color-build-night-1), var(--color-build-night-3));
    color: var(--color-build-on-night);
  }
  .masthead {
    display: block;
    inline-size: 70%;
    block-size: auto;
  }
  .edition {
    margin: 3mm 0 0;
    font-family: var(--font-serif);
    font-style: italic;
    font-size: 11pt;
  }
  .when {
    margin: 8mm 0 1mm;
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-build-muted);
  }
  .cover-title {
    margin: 0 0 6mm;
    font-family: var(--font-serif);
    font-size: 22pt;
    line-height: 1.15;
    color: var(--color-build-ink);
  }
  .contents-head {
    margin: 0 0 2mm;
    font-weight: 700;
    font-size: 8pt;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-build-muted);
  }
  .contents {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .contents li {
    padding-block: 1.5mm;
    border-block-end: 0.3mm solid var(--color-build-line);
    font-family: var(--font-serif);
    font-size: 11pt;
  }
  .back {
    position: absolute;
    inset-inline: 12mm;
    inset-block-end: 14mm;
    text-align: center;
  }
  .back-logo {
    inline-size: 40mm;
    block-size: auto;
  }
  .back-line {
    margin: 2mm 0 1mm;
    font-family: var(--font-serif);
    font-style: italic;
    font-size: 11pt;
  }
  .back-free {
    margin: 0;
    font-size: 8pt;
    color: var(--color-build-muted);
  }

  /* On screen: each A4 side as a small preview. */
  .sheets {
    display: grid;
    gap: 1rem;
  }
  .side-label {
    margin: 0 0 0.25rem;
    font-weight: 700;
    font-size: 0.9rem;
  }
  .zoom {
    zoom: 0.29;
  }
  .halves {
    display: flex;
    inline-size: 297mm;
    border: 1px solid var(--color-border);
  }
  .bw .apage {
    filter: grayscale(1);
  }
  @media (min-width: 30rem) {
    .zoom {
      zoom: 0.4;
    }
  }
  @media (min-width: 48rem) {
    .zoom {
      zoom: 0.62;
    }
  }
  @media (min-width: 64rem) {
    .zoom {
      zoom: 0.8;
    }
  }

  @media print {
    @page booklet {
      size: A4 landscape;
      margin: 0;
    }
    .controls,
    .side-label,
    :global(main > h1) {
      display: none;
    }
    :global(main) {
      margin: 0 !important;
      padding: 0 !important;
      max-inline-size: none !important;
    }
    .sheets {
      display: block;
    }
    .side {
      page: booklet;
      break-after: page;
    }
    .side:last-child {
      break-after: auto;
    }
    .zoom {
      zoom: 1;
    }
    .halves {
      block-size: 210mm;
      border: 0;
    }
  }
</style>
