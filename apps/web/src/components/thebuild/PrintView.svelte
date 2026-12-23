<script lang="ts">
  // Booklet to print and the page-order print (docs/specs/the-build.md TB-13, TB-18, TB-19).
  // The booklet is the eight A5 pages imposed two to a side on A4 landscape (8 | 1, 2 | 7, 6 | 3,
  // 4 | 5), printed both sides and flipped on the short edge; the page order is one A5 page per
  // sheet in reading order, real text, so the browser's Save as PDF makes a tagged PDF. Both are
  // always paper colours, in colour or black and white. The imposed sheets are inert: they read in
  // printing order, so screen readers are sent to the magazine or the text-only view instead.
  // Printing is counted anonymously (paper use, print kind newsletter) when "counting" is on.
  import RegisterWays from '../RegisterWays.svelte';
  import { onMount, tick } from 'svelte';
  import Magazine from './Magazine.svelte';
  import { type BuildIssue, edition } from '../../thebuild/reader';
  import { magazineAddress, openIssue, viewAddress } from '../../thebuild/open';
  import { bookletSheets, impose, printItem } from '../../thebuild/booklet';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    mode?: 'booklet' | 'pages';
    /** The site switch "counting": count prints anonymously. */
    counting?: boolean;
  }
  let { labels, lang, mode = 'booklet', counting = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;

  let issue = $state<BuildIssue | null>(null);
  let status = $state<'loading' | 'ready' | 'signed-out' | 'missing' | 'forbidden'>('loading');
  let ink = $state<'colour' | 'bw'>('colour');
  let back = $state('');
  let other = $state('');
  const ed = $derived(issue ? edition(issue.learners) : null);
  // Eight pages are two A4 sheets; a special edition's four are one (4 | 1, 2 | 3).
  const PAGES = $derived(ed?.pages ?? 8);
  const sides = $derived(impose(PAGES));

  onMount(async () => {
    back = magazineAddress();
    other = viewAddress(mode === 'booklet' ? 'pages' : 'booklet');
    const got = await openIssue(lang);
    issue = got.issue;
    status = got.state;
    if (got.issue && counting) {
      await tick();
      void import('../../impact/prints-start');
    }
  });
</script>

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
{:else if status === 'missing' || !issue}
  <p>{t('build_flip_missing')}</p>
  <p><a href={`${prefix}/build/`}>{t('build_flip_shelf')}</a></p>
{:else}
  {#if counting}
    <span
      hidden
      data-count-print
      data-count-item={printItem(issue.month, issue.special, 'learners')}
      data-count-kind="newsletter"
      data-count-grades=""
      data-count-language={issue.lang}
      data-count-sheets={mode === 'booklet' ? bookletSheets(PAGES) : PAGES / 2}
    ></span>
  {/if}
  <div class="controls">
    <h2>{mode === 'booklet' ? t('build_print_title') : t('build_print_pages_title')}</h2>
    <p>{mode === 'booklet' ? t('build_print_intro') : t('build_print_pages_intro')}</p>
    <fieldset class="ink">
      <legend>{t('build_print_ink')}</legend>
      <label>
        <input type="radio" bind:group={ink} value="colour" />
        {t('build_print_colour')}
      </label>
      <label><input type="radio" bind:group={ink} value="bw" /> {t('build_print_bw')}</label>
    </fieldset>
    <p class="actions">
      <button type="button" class="button" onclick={() => window.print()}>
        {t('build_print_print')}
      </button>
      <a href={`${prefix}/build/how-to-print/`}>{t('build_print_how')}</a>
    </p>
    <p class="links">
      <a href={other}>{mode === 'booklet' ? t('build_print_pages') : t('build_print_title')}</a> ·
      <a href={back}>{t('build_print_back')}</a>
    </p>
    {#if mode === 'booklet'}<p class="note">{t('build_print_order_note')}</p>{/if}
  </div>

  {#if mode === 'booklet'}
    <div class={ink === 'bw' ? 'sheets bw' : 'sheets'} inert>
      {#each sides as s (`${s.sheet}-${s.side}`)}
        <section class="side">
          <p class="side-label">
            {fill(s.side === 'front' ? 'build_print_side_front' : 'build_print_side_back', {
              n: s.sheet
            })}
          </p>
          <div class="halves">
            {#each [s.left, s.right] as p (p)}
              <div class="half">
                <Magazine
                  {labels}
                  issue={ed?.monthly ?? issue.learners}
                  special={ed?.special ?? null}
                  month={issue.month}
                  number={issue.number ?? 1}
                  lang={issue.lang}
                  pictures={issue.pictures}
                  only={[p]}
                />
              </div>
            {/each}
          </div>
        </section>
      {/each}
    </div>
  {:else}
    <div class={ink === 'bw' ? 'in-order bw' : 'in-order'}>
      <Magazine
        {labels}
        issue={ed?.monthly ?? issue.learners}
        special={ed?.special ?? null}
        month={issue.month}
        number={issue.number ?? 1}
        lang={issue.lang}
        pictures={issue.pictures}
      />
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
  /* On screen: each A4 side as a small preview, two A5 pages side by side. */
  .sheets {
    display: grid;
    gap: 1rem;
  }
  .side-label {
    margin: 0 0 0.25rem;
    font-weight: 700;
    font-size: 0.9rem;
  }
  .halves {
    display: flex;
    border: 1px solid var(--color-border);
  }
  .half {
    inline-size: 50%;
  }
  .bw :global(.page) {
    filter: grayscale(1);
  }

  @media print {
    @page booklet {
      size: A4 landscape;
      margin: 0;
    }
    @page a5 {
      size: A5;
      margin: 0;
    }
    .controls,
    .side-label {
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
    .halves {
      inline-size: 297mm;
      block-size: 210mm;
      border: 0;
    }
    .half {
      inline-size: 148.5mm;
      block-size: 210mm;
      display: flex;
      justify-content: center;
    }
    .half :global(.page) {
      break-after: auto;
    }
    .in-order :global(.page) {
      page: a5;
    }
  }
</style>
