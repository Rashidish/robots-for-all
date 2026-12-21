<script lang="ts">
  // The fit check by rendering (docs/specs/the-build.md TB-20, TB-j2), on the drafts site only:
  // the issue in the link's fragment (packages/thebuild/src/fit-link.ts) drawn page by page, each
  // language side by side, with a meter per page measured in this browser. The editor's estimate
  // by characters (fit.ts) proposes the drops; this shows what the pages really do.
  import { onMount, tick } from 'svelte';
  import Magazine from './Magazine.svelte';
  import { decodeFitLink, type FitLink } from '../../../../../packages/thebuild/src/fit-link';
  import type { PictureSlot } from '../../../../../packages/thebuild/src/issue';
  import { measurePage, type PageMeasure } from '../../thebuild/measure';

  interface Props {
    /** The pages' words, per language. */
    labels: Record<string, Record<string, string>>;
    /** This page's own words, in the page's language. */
    text: Record<string, string>;
    /** Stand-in pictures for the slots the issue fills (the issue's own stay in the database). */
    stand: Record<PictureSlot, string>;
  }
  let { labels, text, stand }: Props = $props();

  const PAGES = [1, 2, 3, 4, 5, 6, 7, 8];
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text[key] ?? key);

  let link = $state<FitLink | null>(null);
  let opened = $state(false);
  let results = $state<Record<string, PageMeasure>>({});
  let root = $state<HTMLElement | null>(null);

  const languages = $derived(link ? Object.keys(link.editions) : []);
  const pictures = $derived(
    Object.fromEntries((link?.pictures ?? []).map((s) => [s, { src: stand[s], alt: '' }]))
  );

  async function measure() {
    await tick();
    const images = [...(root?.querySelectorAll('img') ?? [])];
    await Promise.all(
      images.map((img) =>
        img.complete
          ? null
          : new Promise((done) => {
              img.addEventListener('load', done, { once: true });
              img.addEventListener('error', done, { once: true });
            })
      )
    );
    const out: Record<string, PageMeasure> = {};
    root?.querySelectorAll<HTMLElement>('[data-fit]').forEach((cell) => {
      const pg = cell.querySelector<HTMLElement>('.page');
      if (pg) out[cell.dataset['fit'] ?? ''] = measurePage(pg);
    });
    results = out;
  }

  onMount(() => {
    link = decodeFitLink(location.hash);
    opened = true;
    if (link) void measure();
  });

  const verdict = (m: PageMeasure | undefined) =>
    !m ? 'wait' : m.over > 0 ? 'over' : m.wide.length ? 'wide' : 'fits';
</script>

<div bind:this={root} class="fit">
  {#if opened && !link}
    <p role="alert">{t('build_fit_missing')}</p>
  {:else if link}
    <p class="status" role="status">
      {Object.keys(results).length
        ? t('build_fit_done', {
            over: Object.values(results).filter((m) => m.over > 0 || m.wide.length).length
          })
        : t('build_fit_measuring')}
    </p>
    {#each PAGES as n (n)}
      <section class="row" aria-labelledby={`fit-page-${n}`}>
        <h2 id={`fit-page-${n}`}>{t('build_fit_page', { n })}</h2>
        <div class={`langs langs-${Math.min(languages.length, 3)}`}>
          {#each languages as lang (lang)}
            {@const m = results[`${n}-${lang}`]}
            <div class="cell" data-fit={`${n}-${lang}`}>
              <p class={`meter-line ${verdict(m)}`}>
                <strong>{lang}</strong>
                {#if m}
                  <meter min="0" max="1.3" low="0.95" high="1" optimum="0.8" value={m.used}></meter>
                  {t('build_fit_used', { n: Math.round(m.used * 100) })}
                  {#if m.over > 0}· {t('build_fit_over', { n: m.over })}{/if}
                {/if}
              </p>
              {#if m && m.wide.length}
                <ul class="wide">
                  {#each m.wide as w, i (i)}<li>{t('build_fit_wide', { words: w })}</li>{/each}
                </ul>
              {/if}
              <Magazine
                labels={labels[lang] ?? labels['en'] ?? {}}
                issue={link.editions[lang] ??
                  link.editions['en'] ??
                  Object.values(link.editions)[0]}
                month={link.month}
                number={link.number}
                {lang}
                {pictures}
                only={[n]}
              />
            </div>
          {/each}
        </div>
      </section>
    {/each}
  {/if}
</div>

<style>
  .row {
    margin-block: 1.5rem;
  }
  .langs {
    display: grid;
    gap: 1rem;
  }
  @media (min-width: 48rem) {
    .langs-2 {
      grid-template-columns: 1fr 1fr;
    }
    .langs-3 {
      grid-template-columns: 1fr 1fr 1fr;
    }
  }
  .cell {
    min-inline-size: 0;
  }
  .meter-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-block-end: 0.5rem;
  }
  .meter-line.over,
  .meter-line.wide,
  .wide {
    color: var(--color-error);
    font-weight: 700;
  }
  meter {
    inline-size: 8rem;
  }
  .wide {
    font-size: 0.875rem;
    overflow-wrap: anywhere;
  }
</style>
