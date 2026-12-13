<script lang="ts">
  // Modules MOD-27 and MOD-30 (docs/specs/modules.md §5.7, migration 0193): the organisation's
  // admin sees each class's use against the limits a service reads per class, with warnings at 80%
  // and full, and sets a tighter value for a class (never looser than the organisation's). Counts
  // only; the database checks everything.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { limitUse } from '../account/limit-use';

  interface Row {
    limit_id: string;
    unit: string;
    floor: number;
    org_value: number;
    class_id: string;
    class_name: string;
    set_value: number | null;
    value: number;
    used: number | null;
    cap: number | null;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const key = (id: string) => `module_limits_${id.replace(/\./g, '_')}`;

  let rows = $state<Row[] | null>(null);
  let error = $state('');
  let notice = $state('');
  /** The class limit being changed, as limit:class. */
  let open = $state<string | null>(null);
  let draft = $state('');
  let reason = $state('');

  const limits = $derived(
    (rows ?? []).map((r) => r.limit_id).filter((l, i, all) => all.indexOf(l) === i)
  );

  async function load() {
    try {
      rows = await client.rpc<Row[]>('org_module_limits', { p_org: orgId });
    } catch {
      error = t('account_error');
    }
  }
  onMount(load);

  async function save(r: Row, value: number | null) {
    error = '';
    notice = '';
    try {
      await client.rpc('set_module_limit', {
        p_limit: r.limit_id,
        p_level: 'unit',
        p_kind: null,
        p_org: orgId,
        p_unit_kind: 'class',
        p_unit: r.class_id,
        p_value: value,
        p_reason: reason
      });
      notice = t('module_limits_saved');
      open = null;
      await load();
    } catch {
      error = t('module_limits_error');
    }
  }
  function begin(r: Row) {
    open = `${r.limit_id}:${r.class_id}`;
    draft = String(r.value);
    reason = '';
  }
  const draftOk = (r: Row) => {
    const v = Number(draft);
    return Number.isInteger(v) && v >= r.floor && v <= r.org_value && reason.trim().length >= 10;
  };
</script>

<details class="limits">
  <summary>{t('module_limits_title')}</summary>
  <p class="muted">{t('module_limits_intro')}</p>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if rows === null}
    <p>{t('module_list_loading')}</p>
  {:else if rows.length === 0}
    <p>{t('module_limits_none')}</p>
  {:else}
    {#each limits as l (l)}
      {@const these = rows.filter((r) => r.limit_id === l)}
      <h4>{t(key(l))}</h4>
      <p class="muted">
        {t('module_limits_org').replace('{n}', String(these[0]?.org_value ?? ''))}
      </p>
      <ul class="list">
        {#each these as r (r.class_id)}
          {@const use = limitUse(r.used, r.cap)}
          <li>
            <strong>{r.class_name}</strong>
            <span>
              {r.value}
              {#if r.set_value !== null}({t('module_limits_set_by_you')}){/if}
            </span>
            {#if use}
              <span class={use.state === 'ok' ? 'muted' : 'warn'}>
                {t(`module_limits_use_${l === 'build_together.people_per_room' ? 'week' : 'today'}`)
                  .replace('{n}', String(r.used))
                  .replace('{all}', String(r.cap))}
                {#if use.state !== 'ok'}· {t(`module_limits_${use.state}`)}{/if}
              </span>
            {/if}
            {#if open === `${r.limit_id}:${r.class_id}`}
              <div class="edit">
                <label>
                  {t('module_limits_value')
                    .replace('{n}', String(r.floor))
                    .replace('{all}', String(r.org_value))}
                  <input
                    type="number"
                    inputmode="numeric"
                    min={r.floor}
                    max={r.org_value}
                    step="1"
                    bind:value={draft}
                  />
                </label>
                <label>
                  {t('module_limits_reason')}
                  <input minlength="10" maxlength="300" bind:value={reason} />
                </label>
                <button type="button" disabled={!draftOk(r)} onclick={() => save(r, Number(draft))}>
                  {t('module_limits_save')}
                </button>
                {#if r.set_value !== null}
                  <button
                    type="button"
                    disabled={reason.trim().length < 10}
                    onclick={() => save(r, null)}
                  >
                    {t('module_limits_clear')}
                  </button>
                {/if}
                <button type="button" onclick={() => (open = null)}>
                  {t('module_list_done')}
                </button>
              </div>
            {:else}
              <button type="button" onclick={() => begin(r)}>{t('module_list_manage')}</button>
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  {/if}
</details>

<style>
  .list {
    list-style: none;
    padding: 0;
  }
  .list > li {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--color-surface-2);
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: baseline;
  }
  .edit {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .edit input {
    max-width: 100%;
  }
  .muted {
    color: var(--color-muted);
  }
  .warn {
    font-weight: 700;
  }
</style>
