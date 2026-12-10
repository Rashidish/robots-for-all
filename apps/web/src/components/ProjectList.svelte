<script lang="ts">
  // The community project list (project library PL-4, PL-5; PL-b2): every published project, with
  // the same filter bar as the lessons list (grade, Machines topic, cost and "parts I have", all
  // in the address and the parts kept on this phone). The last list is kept for offline reading;
  // photos load only as they scroll into view.
  import { onMount } from 'svelte';
  import { fromQuery, matches, partsFrom, toQuery, type Filters } from '../lessons/filter';
  import { loadHave, phoneStore, saveHave } from '../parts/have';
  import {
    cost,
    fileHref,
    filterable,
    inLanguage,
    loadList,
    loadWords,
    type Prices,
    projectHref,
    type PublicCard,
    randRange
  } from '../projects/library';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    prices: Prices;
    partNames: Record<string, string>;
    machines: Record<string, string>;
  }
  let { labels, lang, prices, partNames, machines }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );
  const DIFFICULTY = ['easy', 'medium', 'hard'];
  const PHASES = ['junior', 'build', 'control', 'integrate'];
  const grade = (g: number) => (g === 0 ? 'R' : String(g));

  let cards = $state<PublicCard[] | null>(null);
  let failed = $state(false);
  let offline = $state(false);
  let gradeF = $state('');
  let machineF = $state('');
  let costF = $state('');
  let have = $state<string[]>([]);
  let haveOpen = $state(false);

  let filters = $derived<Filters>({
    grade: gradeF === '' ? null : Number(gradeF),
    mechanism: null,
    maxCost: costF === '' ? null : Number(costF),
    machine: machineF || null,
    have: have.length ? have : null
  });
  /** This month's featured shelf (PL-8), in its order. */
  let shelf = $derived(
    (cards ?? [])
      .filter((c) => typeof c.featured === 'number')
      .sort((a, b) => (a.featured ?? 0) - (b.featured ?? 0))
  );
  let shown = $derived((cards ?? []).filter((c) => matches(filterable(c, prices), filters)));
  let grades = $derived([...new Set((cards ?? []).flatMap((c) => c.grades))].sort((a, b) => a - b));
  let usedMachines = $derived(
    [...new Set((cards ?? []).flatMap((c) => c.machines))]
      .filter((id) => machines[id])
      .sort((a, b) => (machines[a] ?? a).localeCompare(machines[b] ?? b))
  );
  let usedParts = $derived(
    [...new Set((cards ?? []).flatMap((c) => c.parts.map((p) => p.part)))].sort((a, b) =>
      (partNames[a] ?? a).localeCompare(partNames[b] ?? b)
    )
  );

  const gradesText = (gs: number[]) => {
    const sorted = [...gs].sort((a, b) => a - b);
    const first = sorted[0];
    const last = sorted.at(-1);
    if (first === undefined || last === undefined) return '';
    if (sorted.length === 1) return t('library_grade', { grade: grade(first) });
    const runs = last - first === sorted.length - 1;
    return t('library_grades', {
      grades: runs ? `${grade(first)}–${grade(last)}` : sorted.map(grade).join(', ')
    });
  };

  onMount(() => {
    const store = phoneStore();
    const query = fromQuery(new URLSearchParams(window.location.search));
    gradeF = query.grade === null ? '' : String(query.grade);
    machineF = query.machine ?? '';
    costF = query.maxCost === null ? '' : String(query.maxCost);
    have = query.have ?? loadHave(store) ?? [];
    haveOpen = have.length > 0;
    void Promise.all([loadList(fetch, store), loadWords(fetch, store, lang)]).then(
      ([got, words]) => {
        if (!got) failed = true;
        else {
          cards = got.data.map((c) => inLanguage(c, words, lang));
          offline = got.offline;
        }
      }
    );
  });

  function changed() {
    const ticked = partsFrom(have.join(','));
    saveHave(phoneStore(), ticked);
    history.replaceState(null, '', `${window.location.pathname}${toQuery(filters)}`);
  }

  function reset() {
    gradeF = '';
    machineF = '';
    costF = '';
    have = [];
    changed();
  }
</script>

{#snippet card(c: PublicCard, heading: 'h2' | 'h3')}
  {@const range = cost(c.parts, prices)}
  {#if c.photo}
    <img
      src={fileHref(c.id, c.photo)}
      alt=""
      loading="lazy"
      decoding="async"
      width="320"
      height="240"
    />
  {/if}
  {#if heading === 'h3'}
    <h3><a href={projectHref(c.id, lang)} lang={c.wordsLang}>{c.title}</a></h3>
  {:else}
    <h2><a href={projectHref(c.id, lang)} lang={c.wordsLang}>{c.title}</a></h2>
  {/if}
  {#if heading === 'h2' && typeof c.featured === 'number'}
    <p class="featured">{t('library_featured_tag')}</p>
  {/if}
  <p class="meta">
    {t(`project_phase_${PHASES[c.phase] ?? 'build'}`)} · {gradesText(c.grades)} ·
    {t(`project_difficulty_${DIFFICULTY[c.difficulty - 1] ?? 'easy'}`)}
  </p>
  {#if range[1] > 0}
    <p class="meta">{t('library_cost', { cost: randRange(range) })}</p>
  {/if}
  <p class="meta">
    {t('library_by', { name: c.credit_name })}{c.credit_org ? ` · ${c.credit_org}` : ''}
  </p>
{/snippet}

{#if failed}
  <p role="status">{t('library_failed')}</p>
{:else if cards === null}
  <p role="status">{t('library_loading')}</p>
{:else if cards.length === 0}
  <p>{t('library_empty')}</p>
{:else}
  {#if offline}
    <p class="notice" role="status">{t('library_offline')}</p>
  {/if}
  {#if shelf.length > 0}
    <section class="shelf" aria-labelledby="shelf-title">
      <h2 id="shelf-title">{t('library_featured_title')}</h2>
      <p class="meta">{t('library_featured_about')}</p>
      <ul class="list">
        {#each shelf as c (c.id)}
          <li class="card">{@render card(c, 'h3')}</li>
        {/each}
      </ul>
    </section>
    <h2>{t('library_all_title')}</h2>
  {/if}
  <form class="filters" aria-label={t('library_filter_label')} onchange={changed}>
    <label>
      {t('lessons_filter_grade')}
      <select name="grade" bind:value={gradeF}>
        <option value="">{t('lessons_filter_any')}</option>
        {#each grades as g (g)}
          <option value={String(g)}>{gradesText([g])}</option>
        {/each}
      </select>
    </label>
    {#if usedMachines.length > 0}
      <label>
        {t('lessons_filter_machine')}
        <select name="machine" bind:value={machineF}>
          <option value="">{t('lessons_filter_any')}</option>
          {#each usedMachines as id (id)}
            <option value={id} lang="en">{machines[id]}</option>
          {/each}
        </select>
      </label>
    {/if}
    <label>
      {t('lessons_filter_cost')}
      <select name="cost" bind:value={costF}>
        <option value="">{t('lessons_filter_any')}</option>
        <option value="10">{t('lessons_filter_cost_low')}</option>
        <option value="30">{t('lessons_filter_cost_mid')}</option>
      </select>
    </label>
    {#if usedParts.length > 0}
      <details class="have" open={haveOpen}>
        <summary>{t('lessons_filter_have')}</summary>
        <fieldset>
          <legend>{t('lessons_filter_have_hint')}</legend>
          {#each usedParts as id (id)}
            <label class="tick">
              <input type="checkbox" name="have" value={id} bind:group={have} />
              {partNames[id] ?? id}
            </label>
          {/each}
        </fieldset>
      </details>
    {/if}
  </form>

  {#if shown.length === 0}
    <p role="status">
      {t('library_none')}
      <button type="button" class="link" onclick={reset}>{t('library_reset')}</button>
    </p>
  {/if}
  <ul class="list">
    {#each shown as c (c.id)}
      <li class="card">{@render card(c, 'h2')}</li>
    {/each}
  </ul>
{/if}

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-4);
    margin-bottom: var(--space-4);
  }

  .filters > label {
    display: flex;
    flex-direction: column;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  select {
    min-height: var(--tap);
    min-width: 7.5rem;
    padding: 0 var(--space-2);
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    font-weight: 400;
  }

  .have {
    flex-basis: 100%;
    min-width: 0;
  }

  .have summary {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }

  .have fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    min-width: 0;
    margin: 0;
    padding: var(--space-2) 0 0;
    border: 0;
  }

  .have legend {
    padding: 0;
    font-size: var(--text-sm);
  }

  .tick {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap);
  }

  .tick input {
    width: 1.25rem;
    height: 1.25rem;
  }

  .link {
    min-height: var(--tap);
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-link, var(--color-accent));
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }

  .list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    margin-bottom: var(--space-3);
    border-radius: var(--radius);
    background: var(--color-surface-2);
  }

  .card h2,
  .card h3 {
    margin: 0 0 var(--space-1);
    font-size: 1.125rem;
  }

  .shelf {
    margin-bottom: var(--space-6, 2rem);
  }

  .shelf > .meta {
    margin-bottom: var(--space-4);
  }

  .featured {
    margin: 0 0 var(--space-1);
    color: var(--color-accent);
    font-size: var(--text-sm);
    font-weight: 700;
  }

  .meta {
    margin: 0;
    font-size: var(--text-sm);
  }
</style>
