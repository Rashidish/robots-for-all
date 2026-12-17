<script lang="ts">
  // The lab's picture library (electronics lab EL-17 to EL-19): a sheet from the bottom of the
  // screen with the parts by family, a search, each part's picture, voltage and job, and a link
  // to its Electronics topic. A lesson's kit shows first (Show all parts lifts it). Pictures are
  // the topics' own, loaded only once the sheet is open, so the lab stays light until then.
  import { FAMILIES, type Family, LIBRARY, shownParts } from '../lab/library';
  import type { PartKind } from '../../../../packages/circuit/src/parts';

  interface Props {
    labels: Record<string, string>;
    /** The lesson's kit (EL-18); empty shows every part. */
    kit: PartKind[];
    /** Electronics topics on this site (a withdrawn topic gets no link). */
    topics: string[];
    partName: (kind: PartKind) => string;
    onplace: (kind: PartKind) => void;
  }
  let { labels, kit, topics, partName, onplace }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let dialog = $state<HTMLDialogElement | null>(null);
  let open = $state(false);
  let family = $state<Family | 'all'>('all');
  let allParts = $state(false);
  let search = $state('');
  const parts = $derived(shownParts(family, kit, allParts, search, partName));

  let fetched = false;
  function show() {
    open = true;
    // Every part's picture once, so the whole library works offline afterwards (EL-19).
    if (!fetched) {
      fetched = true;
      for (const picture of new Set(LIBRARY.map((p) => p.picture)))
        void fetch(picture).catch(() => undefined);
    }
    if (dialog?.showModal) dialog.showModal();
  }
  function close() {
    dialog?.close();
  }
  function place(kind: PartKind) {
    onplace(kind);
    close();
  }
</script>

<button type="button" class="open" data-guide="library" onclick={show}>{t('lab_library')}</button>

<dialog
  bind:this={dialog}
  class="library"
  aria-labelledby="lab-library-title"
  onclose={() => (open = false)}
>
  <div class="head">
    <h2 id="lab-library-title">{t('lab_library')}</h2>
    <button type="button" onclick={close}>{t('lab_library_close')}</button>
  </div>
  <label class="search">
    {t('lab_library_search')}
    <input type="search" bind:value={search} />
  </label>
  <div class="families" role="group" aria-label={t('lab_library_families')}>
    <button type="button" aria-pressed={family === 'all'} onclick={() => (family = 'all')}>
      {t('lab_family_all')}
    </button>
    {#each FAMILIES as f (f)}
      <button type="button" aria-pressed={family === f} onclick={() => (family = f)}>
        {t(`lab_family_${f}`)}
      </button>
    {/each}
  </div>
  {#if kit.length}
    <p class="kit">
      {allParts ? t('lab_library_all_note') : t('lab_library_kit_note')}
      <button type="button" aria-pressed={allParts} onclick={() => (allParts = !allParts)}>
        {t('lab_library_show_all')}
      </button>
    </p>
  {/if}
  {#if open}
    <ul class="parts">
      {#each parts as p (p.kind)}
        <li>
          <img src={p.picture} alt="" width="56" height="56" />
          <div class="about">
            <strong>{partName(p.kind)}</strong>
            <span class="volts">{p.volts}</span>
            <span class="job">{t(`lab_job_${p.kind.replace('-', '_')}`)}</span>
            {#if topics.includes(p.topic)}
              <a href={`/electronics/${p.topic}/`}>{t('lab_library_topic')}</a>
            {/if}
          </div>
          <button type="button" class="add" onclick={() => place(p.kind)}>
            {t('lab_library_add').replace('{n}', partName(p.kind))}
          </button>
        </li>
      {:else}
        <li class="none">{t('lab_library_none')}</li>
      {/each}
    </ul>
  {/if}
</dialog>

<style>
  .open {
    margin: 0.25rem 0;
  }
  .library {
    width: 100%;
    max-width: 40rem;
    max-height: 80vh;
    margin: auto auto 0;
    border: 0;
    border-radius: 12px 12px 0 0;
    padding: 0.75rem 1rem 1rem;
    box-sizing: border-box;
    background: var(--color-surface);
    color: var(--color-text);
  }
  .library::backdrop {
    background: color-mix(in srgb, var(--color-on-soft) 50%, transparent);
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .head h2 {
    margin: 0;
    font-size: 1.125rem;
  }
  .search {
    display: block;
    margin: 0.5rem 0;
  }
  .search input {
    display: block;
    width: 100%;
    box-sizing: border-box;
    min-height: 2.75rem;
  }
  .families {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .families button,
  .kit button,
  .add,
  .head button {
    min-height: 2.75rem;
  }
  .kit {
    margin: 0.5rem 0;
  }
  .parts {
    list-style: none;
    padding: 0;
    margin: 0.5rem 0 0;
  }
  .parts li {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.5rem 0;
    border-top: 1px solid var(--color-border);
  }
  .parts img {
    flex: none;
  }
  .about {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    font-size: 0.875rem;
  }
  .about strong {
    font-size: 1rem;
  }
  /* With a phone's larger text the button may not fit beside the words: it wraps instead of
     pushing past the screen's edge. */
  .add {
    flex: 0 1 auto;
    max-width: 40%;
    overflow-wrap: anywhere;
  }
</style>
