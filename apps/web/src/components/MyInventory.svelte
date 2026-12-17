<script lang="ts">
  // My inventory (inventory spec IN-8; IN-c1): an individual adult's own kits, parts,
  // consumables and boards, kept only on this phone, with export and import as a file. Nothing is
  // sent to our servers. Adults only: the page asks for an adult's sign-in, which never leaves the
  // phone here either.
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { saveFile } from '../account/download';
  import {
    MINE_KINDS,
    browserMine,
    emptyMine,
    mergeImport,
    mineFile,
    mineFormFrom,
    mineFromForm,
    mineProblems,
    readMineFile,
    type MineForm,
    type MyItem
  } from '../inventory/mine';

  interface Props {
    labels: Record<string, string>;
    partNames: Record<string, string>;
  }
  let { labels, partNames }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const partName = (id: string) => partNames[id] ?? id;
  const partIds = $derived(
    Object.keys(partNames).sort((a, b) => partName(a).localeCompare(partName(b)))
  );

  const store = browserMine();
  type Phase = 'loading' | 'signin' | 'ready';
  let phase = $state<Phase>('loading');
  let items = $state<MyItem[]>([]);
  let note = $state('');
  let editing = $state<string | null>(null);
  let form = $state<MineForm>(emptyMine());
  let problems = $state<string[]>([]);
  let removing = $state<string | null>(null);

  const isLow = (i: MyItem) =>
    i.kind === 'consumable' && i.reorder_level !== null && i.quantity <= i.reorder_level;
  const nameOf = (i: MyItem) =>
    i.kind === 'board'
      ? `${i.code ?? ''}${i.name ? ` (${i.name})` : ''}`
      : (i.name ?? (i.part ? partName(i.part) : ''));
  const sorted = $derived(
    MINE_KINDS.map((kind) => ({
      kind,
      items: items.filter((i) => i.kind === kind).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    })).filter((g) => g.items.length > 0)
  );

  onMount(() => {
    void (async () => {
      const s = await browserClient()
        .session()
        .catch(() => null);
      if (!s) {
        phase = 'signin';
        return;
      }
      items = await store.list().catch(() => []);
      phase = 'ready';
    })();
  });

  const newId = () =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  function startAdd() {
    form = emptyMine();
    problems = [];
    editing = 'new';
  }
  function startEdit(i: MyItem) {
    form = mineFormFrom(i);
    problems = [];
    editing = i.id;
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    problems = mineProblems(form);
    if (problems.length) return;
    const id = editing === 'new' || editing === null ? newId() : editing;
    items = await store.put(mineFromForm(form, id, Date.now()));
    editing = null;
    note = t('inventory_saved');
  }

  async function remove(id: string) {
    items = await store.remove(id);
    removing = null;
    note = t('inventory_removed');
  }

  function exportFile() {
    saveFile(
      new Blob([mineFile(items)], { type: 'application/json' }),
      `my-inventory-${new Date().toISOString().slice(0, 10)}.json`
    );
    note = t('inventory_mine_exported');
  }

  async function importFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const read = readMineFile(await file.text());
    if (!read) {
      note = t('inventory_mine_bad_file');
      return;
    }
    const merged = mergeImport(items, read.items);
    items = await store.replaceAll(merged.items);
    note = `${t('inventory_mine_imported')} ${merged.added + merged.updated}`;
  }
</script>

<section class="mine" aria-live="polite">
  {#if phase === 'loading'}
    <p>{t('inventory_loading')}</p>
  {:else if phase === 'signin'}
    <p>{t('inventory_signin')}</p>
    <p><a href="/me/">{t('inventory_signin_link')}</a></p>
  {:else}
    <p class="notice">{t('inventory_mine_phone_only')}</p>
    {#if note}<p class="note">{note}</p>{/if}

    {#if editing}
      <form class="edit" onsubmit={save}>
        <h2>{t(editing === 'new' ? 'inventory_add_title' : 'inventory_change_title')}</h2>
        <fieldset>
          <legend>{t('inventory_kind')}</legend>
          {#each MINE_KINDS as k (k)}
            <label class="choice">
              <input type="radio" bind:group={form.kind} value={k} />
              {t(`inventory_kind_${k}`)}
            </label>
          {/each}
        </fieldset>
        {#if form.kind === 'board'}
          <label class="field">
            {t('inventory_mine_code')}
            <input type="text" maxlength="20" autocapitalize="characters" bind:value={form.code} />
          </label>
          <label class="field">
            {t('inventory_mine_board_name')}
            <input type="text" maxlength="60" bind:value={form.name} />
          </label>
        {:else}
          <label class="field">
            {t('inventory_part')}
            <select bind:value={form.part}>
              <option value="">{t('inventory_part_none')}</option>
              {#each partIds as p (p)}
                <option value={p}>{partName(p)}</option>
              {/each}
            </select>
          </label>
          {#if !form.part}
            <label class="field">
              {t('inventory_name')}
              <input type="text" maxlength="60" bind:value={form.name} />
            </label>
          {/if}
          <label class="field">
            {t('inventory_quantity')}
            <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={form.quantity} />
          </label>
        {/if}
        <label class="field">
          {t('inventory_place')}
          <input type="text" maxlength="40" bind:value={form.place} />
        </label>
        {#if form.kind === 'consumable'}
          <label class="field">
            {t('inventory_reorder')}
            <input
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              bind:value={form.reorder_level}
            />
          </label>
        {/if}
        {#if problems.length}
          <ul class="problems">
            {#each problems as p (p)}<li>{t(p)}</li>{/each}
          </ul>
        {/if}
        <div class="row">
          <button type="submit">{t('inventory_save')}</button>
          <button type="button" onclick={() => (editing = null)}>{t('inventory_cancel')}</button>
        </div>
      </form>
    {:else}
      <div class="row">
        <button type="button" onclick={startAdd}>{t('inventory_add')}</button>
        <button type="button" onclick={exportFile} disabled={items.length === 0}>
          {t('inventory_mine_export')}
        </button>
        <label class="file">
          {t('inventory_mine_import')}
          <input type="file" accept="application/json,.json" onchange={(e) => void importFile(e)} />
        </label>
      </div>
      {#if items.length === 0}
        <p>{t('inventory_empty')}</p>
      {/if}
      {#each sorted as g (g.kind)}
        <section>
          <h2>{t(`inventory_group_${g.kind}`)}</h2>
          <ul class="items">
            {#each g.items as i (i.id)}
              <li class:low={isLow(i)}>
                <div class="top">
                  <span class="name">{nameOf(i)}</span>
                  {#if i.kind !== 'board'}<span class="qty">{i.quantity}</span>{/if}
                </div>
                {#if i.place}<p class="muted">{i.place}</p>{/if}
                {#if isLow(i)}
                  <p class="muted">{t('inventory_low_title')}</p>
                {/if}
                <div class="row">
                  <button type="button" onclick={() => startEdit(i)}>
                    {t('inventory_change')}
                  </button>
                  {#if removing === i.id}
                    <button type="button" onclick={() => void remove(i.id)}>
                      {t('inventory_remove_sure')}
                    </button>
                  {:else}
                    <button type="button" onclick={() => (removing = i.id)}>
                      {t('inventory_remove')}
                    </button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    {/if}
  {/if}
</section>

<style>
  .mine {
    max-width: 40rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0.5rem 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin: 0.5rem 0;
  }
  .file {
    display: inline-flex;
    flex-direction: column;
    gap: 0.25rem;
    max-width: 100%;
  }
  .items {
    list-style: none;
    padding: 0;
  }
  .items li {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.5rem 0.75rem;
    margin: 0.5rem 0;
    background: var(--color-surface);
  }
  .items li.low {
    border-color: var(--color-error);
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .qty {
    font-weight: 700;
  }
  .muted {
    color: var(--color-muted);
  }
  .notice {
    background: var(--color-soft);
    color: var(--color-on-soft);
    padding: 0.5rem;
    border-radius: 0.5rem;
  }
  .problems {
    color: var(--color-error);
  }
  .choice {
    display: inline-flex;
    gap: 0.25rem;
    margin-right: 1rem;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    margin: 0.5rem 0;
    min-width: 0;
  }
  select,
  input {
    max-width: 100%;
  }
</style>
